import { Prisma } from "@prisma/client";
import { categoryService } from "@server/catalog/category.service";
import { productService } from "@server/catalog/product.service";
import type { SuggestionField, SuggestionFill } from "@server/catalog/suggestion-marks.types";
import { videoReadService } from "@server/content/video/video-read.service";
import { writingService } from "@server/content/writing.service";
import { idempotencyKeyFor, writingPort, type PreparedWriting } from "@server/content/writing/port";
import { SPEND_REFUSAL, SpendRefused, spendGuard, type SpendRefusalReason } from "@server/content/writing/spend-guard";
import { WRITING_FAILURE, WRITING_PURPOSE, WRITING_TIER, WritingFailure, suggestionOf, type ListingSuggestion, type WritingPurpose } from "@server/content/writing/writing.types";
import { featureAccessService } from "@server/subscriptions/feature-access.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { NotFoundError } from "@server/shared/domain-error";
import { istDayWindow, istMonthWindow } from "@server/shared/ist-windows";
import { prisma } from "@server/shared/prisma";

import { assistAskRepository, type AssistAskRow } from "../assist-ask.repository";
import { countsAsNew, refusalForCounts, usageLeft } from "../assist-counts";
import { assistProblem, assistRefused } from "../assist-refusal";
import { assistSettings } from "../assist-settings";
import { ASSIST_PROBLEM, ASSIST_REFUSAL, LEDGERED_REFUSALS, SUGGESTION_STATUS, type AssistRefusal, type AssistUsageDTO, type SuggestionResultDTO, type SuggestionStatus } from "../assist.types";
import { listingQuestionsService } from "../listing-questions.service";
import { productMeasureService } from "../product-measure.service";
import { chatRecordService } from "../chat/chat-record.service";
import { CHAT_AUTHOR, CHAT_MESSAGE_KIND } from "../chat/chat.types";

/**
 * The assistant (ai-listing-assist D16): one ask for a suggestion, from replay to the result the device shows.
 * `suggestFor` is the part another feature reuses with its own purpose; `suggest` is the form's ask.
 *
 * Deviation from D8: applying is one conditional statement (U4), so the signal and the 11-second deadline are checked
 * just before it rather than inside it. The statement fills only empty fields, so the worst a late pass does is the
 * same fill the org would see marked on their next read.
 */

/** How long after arrival a reply may still be applied (D8): the device gives up at 15 seconds, the server before. */
export const APPLY_DEADLINE_MS = 11_000;
/** The questions shown beside a suggestion (W4). */
const QUESTIONS_SHOWN = 3;

export interface SuggestInput {
  orgId: string;
  productId: string;
  /** The device's id for this tap; a seen one replays (Q36). */
  askId: string;
  notes: string;
  /** The video read this ask follows ("Write it again" after Use this video): its photos must all still be on the product (video-input D6, Q13). */
  readId?: string;
  /** The instant the request arrived, from which the apply deadline runs (D8). */
  arrivedAt: number;
  signal: AbortSignal;
  /** A worker's ask, with no request waiting: no signal to honour and no 11-second apply deadline (bulk-photo-drop D5). */
  background?: boolean;
  /** Who tapped, for the chat's `SUGGESTION` line (listing-chat D9); a worker's ask names no one and the line is the chat's own. */
  actor?: { userId: string; team: boolean };
}

const subjectOf = (productId: string) => `product:${productId}`;

/** A spend refusal in the assistant's words; the chat's read answers with the same ones (listing-chat D4). */
export const FROM_SPEND: Record<SpendRefusalReason, AssistRefusal> = {
  [SPEND_REFUSAL.PLATFORM_OFF]: ASSIST_REFUSAL.PLATFORM_OFF,
  [SPEND_REFUSAL.SHOP_MONEY]: ASSIST_REFUSAL.SHOP_MONEY,
  [SPEND_REFUSAL.LISTING_MONTH]: ASSIST_REFUSAL.LISTING_MONTH,
  [SPEND_REFUSAL.IMAGE_MONTH]: ASSIST_REFUSAL.CEILING,
  [SPEND_REFUSAL.CEILING]: ASSIST_REFUSAL.CEILING,
};

/** A decision under the lock that rolls the transaction back and is recorded after it. */
class Refused extends Error {
  constructor(readonly reason: AssistRefusal, readonly until: Date | null) {
    super(reason);
  }
}

/** What is left of the shop's limits, and whether a tap would be refused now (W1, R10, R11). */
async function usage(orgId: string, now: Date = new Date()): Promise<AssistUsageDTO> {
  const settings = assistSettings();
  const [today, thisMonth, standing, allowed] = await Promise.all([
    assistAskRepository.countedBetween(orgId, istDayWindow(now)),
    assistAskRepository.countedBetween(orgId, istMonthWindow(now)),
    spendGuard.writingStanding(orgId, now),
    featureAccessService.can(orgId, FEATURE.AI_LISTING),
  ]);
  const limits = { shopDailyProducts: settings.shopDailyProducts, shopMonthlyProducts: settings.shopMonthlyProducts };
  const refusal = !allowed ? { reason: ASSIST_REFUSAL.FEATURE_OFF, until: null } : standing ? { reason: FROM_SPEND[standing.refusal], until: standing.pausedUntil?.toISOString() ?? null } : null;
  return { ...usageLeft({ today, thisMonth }, limits), standing: refusal };
}

async function questionsFor(orgId: string, productId: string) {
  const all = (await listingQuestionsService.forProduct(orgId, productId)).questions;
  return { questions: all.slice(0, QUESTIONS_SHOWN), questionsTotal: all.length };
}

interface Outcome {
  status: SuggestionStatus;
  writingId: string | null;
  reply: ListingSuggestion;
  applied: SuggestionField[];
  dropped: SuggestionField[];
  contactStripped: boolean;
  onSale: boolean;
  photosUsed: number;
  replayed: boolean;
}

async function result(input: { orgId: string; productId: string; askId: string }, outcome: Outcome): Promise<SuggestionResultDTO> {
  const [questions, now, asked] = await Promise.all([
    questionsFor(input.orgId, input.productId),
    usage(input.orgId),
    assistAskRepository.unrefusedOn(subjectOf(input.productId)),
  ]);
  const { reply, ...rest } = outcome;
  return { askId: input.askId, ...rest, offers: reply as SuggestionFill, askedOnProduct: asked.length, ...questions, usage: now };
}

/** A seen ask id answers from what was stored; nothing is counted or charged again (Q36). */
async function replay(input: SuggestInput, seen: AssistAskRow): Promise<SuggestionResultDTO> {
  if (seen.orgId !== input.orgId || seen.subjectKey !== subjectOf(input.productId)) {
    throw assistProblem(ASSIST_PROBLEM.ASK_NOT_THIS_PRODUCT, "That ask belongs to another product.", 409);
  }
  if (seen.refusedFor) throw assistRefused(seen.refusedFor as AssistRefusal, null);
  // Still being answered by the first tap: it is neither a result nor a failure yet.
  if (seen.status === null) throw assistProblem(ASSIST_PROBLEM.ASK_IN_PROGRESS, "That ask is still being written.", 409);
  const row = seen.writingId ? await writingService.ownRow(seen.writingId, input.orgId) : null;
  const basis = await productService.assistBasis(input.orgId, input.productId);
  // A reply that was not used (photos changed, Q34) is not handed out by a replay either.
  const settled = seen.status === SUGGESTION_STATUS.WRITTEN && row?.reply && (row.state === "DONE" || row.state === "PARTLY_DROPPED");
  return await result(input, {
    status: (seen.status as SuggestionStatus | null) ?? SUGGESTION_STATUS.UNAVAILABLE,
    writingId: settled ? row.id : null,
    // An ask is always a LISTING_SUGGEST, so its stored reply is a suggestion, never a bulk grouping.
    reply: settled ? suggestionOf(row.reply) : {},
    applied: seen.appliedFields as SuggestionField[],
    dropped: row?.droppedFields ?? [],
    contactStripped: row?.contactStripped ?? false,
    onSale: basis?.onSale ?? false,
    photosUsed: basis?.photoAssetIds.length ?? 0,
    replayed: true,
  });
}

/**
 * Under the shop's lock, in one transaction: the counts, the money, and the ask's row. A refusal rolls it back and is
 * recorded after, in a statement of its own (D9). Returns the reservation, re-keyed if another ask took the attempt number.
 */
async function admit(input: SuggestInput, prepared: PreparedWriting, now: Date) {
  const settings = assistSettings();
  const subjectKey = subjectOf(input.productId);
  return await prisma.$transaction(async (tx) => {
    await spendGuard.lockShop(tx, input.orgId);
    const prior = await assistAskRepository.unrefusedOn(subjectKey, tx);
    const attempt = prior.length + 1;
    const asNew = countsAsNew(prior, settings.asksPerProduct);
    if (asNew) {
      const counted = {
        today: await assistAskRepository.countedBetween(input.orgId, istDayWindow(now), tx),
        thisMonth: await assistAskRepository.countedBetween(input.orgId, istMonthWindow(now), tx),
      };
      const refusal = refusalForCounts(counted, settings);
      if (refusal) throw new Refused(refusal, refusal === ASSIST_REFUSAL.SHOP_MONTH ? istMonthWindow(now).end : null);
    }
    const keyed: PreparedWriting = prepared.request.attempt === attempt ? prepared : { ...prepared, request: { ...prepared.request, attempt }, idempotencyKey: idempotencyKeyFor({ ...prepared.request, attempt }) };
    const reserved = await spendGuard.reserve(tx, keyed, now);
    await assistAskRepository.insert({ askId: input.askId, orgId: input.orgId, subjectKey, attempt, countedAsNew: asNew, writingId: reserved.row.id }, tx);
    return { keyed, reserved };
  });
}

/** Whether a failure of `admit` is a refusal to record, and which. */
function refusalOf(error: unknown): { reason: AssistRefusal; until: Date | null } | null {
  if (error instanceof Refused) return { reason: error.reason, until: error.until };
  if (error instanceof SpendRefused) return { reason: FROM_SPEND[error.reason], until: error.pausedUntil };
  return null;
}

const isRepeatedAskId = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/**
 * A Flex call that failed for any reason but a safety refusal is tried once more at the standard tier, as a second `Writing`
 * row under the same ask (bulk-photo-drop D3, D5). The guard may refuse it; then the first failure stands.
 */
async function standardFallback(keyed: PreparedWriting, signal: AbortSignal) {
  const second = await writingPort.prepare({ ...keyed.request, tier: WRITING_TIER.STANDARD });
  const reserved = await prisma.$transaction((tx) => spendGuard.reserve(tx, second));
  return await writingPort.run(second, reserved, signal);
}

/** The ask end to end for `purpose`: replay, refuse, reserve, call, apply to a draft, record, answer. */
async function suggestFor(purpose: WritingPurpose, input: SuggestInput, options: { fallback?: boolean } = {}): Promise<SuggestionResultDTO> {
  const seen = await assistAskRepository.byAskId(input.askId);
  if (seen) return await replay(input, seen);

  const basis = await productService.assistBasis(input.orgId, input.productId);
  if (!basis) throw new NotFoundError("Product not found");
  if (!(await featureAccessService.can(input.orgId, FEATURE.AI_LISTING))) throw assistRefused(ASSIST_REFUSAL.FEATURE_OFF, null);
  if (basis.photoAssetIds.length === 0) throw assistProblem(ASSIST_PROBLEM.NO_PHOTO, "Add a photo first, so there is something to write from.", 422);

  const unusable = (status: SuggestionStatus = SUGGESTION_STATUS.UNAVAILABLE): Promise<SuggestionResultDTO> =>
    result(input, { status, writingId: null, reply: {}, applied: [], dropped: [], contactStripped: false, onSale: basis.onSale, photosUsed: basis.photoAssetIds.length, replayed: false });

  if (input.readId) {
    // A photo the read saw that has been removed means the ask is not made, and nothing is charged (ai-listing-assist Q34; video-input Q13).
    const saw = await videoReadService.photosSeen({ orgId: input.orgId, productId: input.productId }, input.readId);
    if (!saw) throw new NotFoundError("Video not found");
    if (!saw.every((id) => basis.photoAssetIds.includes(id))) return await unusable(SUGGESTION_STATUS.PHOTOS_CHANGED);
  }

  const subjectKey = subjectOf(input.productId);
  const asked = await assistAskRepository.unrefusedOn(subjectKey);
  let prepared: PreparedWriting;
  try {
    prepared = await writingPort.prepare({
      purpose,
      orgId: input.orgId,
      subjectKey,
      attempt: asked.length + 1,
      input: { notes: input.notes, categories: await categoryService.leafPaths() },
      imageAssetIds: basis.photoAssetIds,
    });
  } catch (error) {
    // No model configured, or no rate for the day: nothing is reserved, counted or charged (D4).
    if (error instanceof WritingFailure) return await unusable();
    throw error;
  }

  let admitted: Awaited<ReturnType<typeof admit>>;
  try {
    admitted = await admit(input, prepared, new Date());
  } catch (error) {
    const refusal = refusalOf(error);
    if (refusal) {
      if (LEDGERED_REFUSALS.includes(refusal.reason)) {
        // A failure to record must not turn the refusal into a 500.
        await assistAskRepository.insertRefused({ askId: input.askId, orgId: input.orgId, subjectKey, attempt: asked.length + 1 }, refusal.reason).catch((cause: unknown) => console.error("[assist] refusal not recorded", cause));
      }
      throw assistRefused(refusal.reason, refusal.until);
    }
    // Two taps with one ask id met under the lock: the second is a replay of the first.
    if (isRepeatedAskId(error)) {
      const first = await assistAskRepository.byAskId(input.askId);
      if (first) return await replay(input, first);
    }
    throw error;
  }

  const started = Date.now();
  let status: SuggestionStatus = SUGGESTION_STATUS.UNAVAILABLE;
  let reply: ListingSuggestion = {};
  let writingId: string | null = null;
  let dropped: SuggestionField[] = [];
  let contactStripped = false;
  try {
    let written;
    try {
      written = await writingPort.run(admitted.keyed, admitted.reserved, input.signal);
    } catch (error) {
      if (!options.fallback || !(error instanceof WritingFailure) || (error.kind !== WRITING_FAILURE.UNAVAILABLE && error.kind !== WRITING_FAILURE.UNCERTAIN)) throw error;
      try {
        written = await standardFallback(admitted.keyed, input.signal);
      } catch (second) {
        // A guard refusal of the fallback leaves the first failure as the ask's end.
        if (second instanceof SpendRefused) throw error;
        throw second;
      }
      await assistAskRepository.pointAt(input.askId, written.writingId);
    }
    ({ reply, writingId, contactStripped } = written);
    dropped = written.droppedFields;
    status = Object.keys(reply).length > 0 ? SUGGESTION_STATUS.WRITTEN : SUGGESTION_STATUS.NOTHING_USABLE;
  } catch (error) {
    if (!(error instanceof WritingFailure)) {
      await assistAskRepository.settle(input.askId, SUGGESTION_STATUS.UNAVAILABLE, []);
      throw error;
    }
    // A provider's refusal of a photo is not routed around (A12); everything else is "try again or write it yourself".
    status = error.kind === WRITING_FAILURE.REFUSED ? SUGGESTION_STATUS.PHOTO_REFUSED : SUGGESTION_STATUS.UNAVAILABLE;
  }
  const waitMs = Date.now() - started;

  let applied: SuggestionField[] = [];
  let onSale = basis.onSale;
  try {
    if (status === SUGGESTION_STATUS.WRITTEN) {
      const now = await productService.assistBasis(input.orgId, input.productId);
      const photosKept = !!now && basis.photoAssetIds.every((id) => now.photoAssetIds.includes(id));
      onSale = now?.onSale ?? onSale;
      if (!photosKept) {
        status = SUGGESTION_STATUS.PHOTOS_CHANGED;
        reply = {};
      } else if (!onSale && (input.background || (!input.signal.aborted && Date.now() - input.arrivedAt <= APPLY_DEADLINE_MS)) && writingId) {
        applied = await productService.applySuggestion(input.orgId, input.productId, writingId, reply as SuggestionFill);
      }
    }
  } finally {
    // Whatever happened, the ask ends: a replay must not wait on a row that never settles.
    await assistAskRepository.settle(input.askId, status, applied);
    await productMeasureService.suggested(input.productId, input.orgId, { applied: applied.length > 0, waitMs });
  }
  // The chat says what was filled, after the apply committed and never failing it; a no-op when the product has no chat (D1).
  if (applied.length > 0) {
    await chatRecordService.recordMessage({
      productId: input.productId, authorKind: input.actor ? (input.actor.team ? CHAT_AUTHOR.TEAM : CHAT_AUTHOR.SHOP) : CHAT_AUTHOR.CHAT,
      authorId: input.actor?.userId, kind: CHAT_MESSAGE_KIND.SUGGESTION, facts: applied,
    });
  }
  return await result(input, { status, writingId, reply, applied, dropped, contactStripped, onSale, photosUsed: basis.photoAssetIds.length, replayed: false });
}

export const assistService = {
  /** The form's ask (`LISTING_SUGGEST`). */
  suggest: (input: SuggestInput) => suggestFor(WRITING_PURPOSE.LISTING_SUGGEST, input),
  /** A batch's background ask (`BULK_SUGGEST`): the half-price tier, then the standard one once (bulk-photo-drop D5). */
  suggestInBatch: (input: Omit<SuggestInput, "background" | "signal" | "arrivedAt">) =>
    suggestFor(WRITING_PURPOSE.BULK_SUGGEST, { ...input, background: true, signal: new AbortController().signal, arrivedAt: Date.now() }, { fallback: true }),
  /** What is left of a shop's limits; no model is called. */
  usage,
};
