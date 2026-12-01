import type { Prisma } from "@prisma/client";
import { messagingSettingsService } from "@server/campaigns/messaging-settings.service";
import { shopDetailsService } from "@server/catalog/shop-details.service";
import { socialOwners } from "@server/channels/social-owners.service";
import { inboxRead } from "@server/inbox/inbox-read.service";
import { inboxSendService } from "@server/inbox/inbox-send.service";
import { inboxWaiting } from "@server/inbox/inbox-waiting.service";
import { NEEDS_YOU_REASON } from "@server/inbox/inbox.types";
import { appUrl } from "@server/shared/app-url";
import { recordAdminActionIn } from "@server/shared/audit/audit.service";
import { ConflictError, NotFoundError } from "@server/shared/domain-error";
import { enqueue } from "@server/shared/jobs";
import { prisma } from "@server/shared/prisma";
import { ROUTES } from "@server/shared/routes";
import type { FactOf } from "@server/shared/social-events/facts";
import { PermanentFactError } from "@server/shared/social-events/sinks";
import { AUTOMATIONS_COPY } from "./automations-copy";
import { answerFor, greetingText, handoverText, languageOf, offeredQuestions, openingOf, type AnswerSources } from "./auto-reply-answers";
import { autoReplyGreetSpec, type AutoReplyGreetPayload } from "./auto-reply.job";
import { autoReplyPendingRepository } from "./auto-reply-pending.repository";
import { decide, DEFAULT_KEYWORDS } from "./auto-reply-rules";
import { autoReplySettingsRepository, type AutoReplySettingsRow } from "./auto-reply-settings.repository";
import {
  autoReplyParts,
  autoReplySettingsChange,
  AUTO_DECISION,
  HANDOVER_REASON,
  QUESTIONS,
  type AutoDecision,
  type AutoReplyParts,
  type AutoReplySettingsDTO,
  type QuestionId,
} from "./auto-replies.types";

/** Automatic replies to DMs (social-selling/enquiry-autoreplies D1, D2): the shop's settings and the inbound-message sink's decision. */

type Inbound = FactOf<"inbound-message">;

const HOUR = 3_600_000;
const RESOURCE = "AutoReplySettings";

/** Stored parts that no longer read (an older shape) fall back to the defaults rather than stop every reply. */
function readParts(json: Prisma.JsonValue | undefined): AutoReplyParts {
  const parsed = autoReplyParts.safeParse(json ?? {});
  return parsed.success ? parsed.data : {};
}

function mergeParts(stored: AutoReplyParts, change: AutoReplyParts): AutoReplyParts {
  return {
    greeting: change.greeting ?? stored.greeting,
    questions: { ...stored.questions, ...change.questions },
  };
}

function toDto(row: AutoReplySettingsRow | null): AutoReplySettingsDTO {
  const parts = readParts(row?.parts);
  return {
    enabled: row?.enabled ?? false,
    greeting: { en: row?.greetingEn ?? AUTOMATIONS_COPY.greetingEn, hi: row?.greetingHi ?? AUTOMATIONS_COPY.greetingHi },
    greetingOn: parts.greeting?.enabled ?? true,
    questions: QUESTIONS.map((id) => {
      const part = parts.questions?.[id];
      return { id, enabled: part?.enabled ?? true, keywords: part?.keywords ?? DEFAULT_KEYWORDS[id], wording: part?.wording ?? null };
    }),
    starterQuestions: (row?.starterQuestions ?? []) as QuestionId[],
    version: row?.version ?? 0,
  };
}

/** What answers can be drawn from, read live (D4); a shop with no profile yet answers only in its own words. */
async function sourcesOf(orgId: string): Promise<AnswerSources> {
  try {
    const details = await shopDetailsService.get(orgId);
    return {
      shopName: details.name,
      storeUrl: `${appUrl()}${ROUTES.store(details.handle)}`,
      location: details.location?.trim() || null,
      returnsPreset: details.returnsPreset,
      promiseNote: details.promiseNote?.trim() || null,
    };
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error;
    return { shopName: null, storeUrl: null, location: null, returnsPreset: null, promiseNote: null };
  }
}

const GREET = "greet";
const replyKey = (conversationId: string, messageId: string, what: string) => `${conversationId}:${messageId}:${what}`;

interface Decided {
  conversationId: string;
  decision: AutoDecision;
  personName: string | null;
  settings: AutoReplySettingsDTO;
  sources: AnswerSources;
}

/** An automatic send the inbox refuses (a member replied meanwhile, the window shut, the platform not built) is dropped, never retried: a late answer is worse than none. */
async function sendOrDrop(input: { orgId: string; conversationId: string; key: string; text: string }): Promise<boolean> {
  try {
    await inboxSendService.sendAutomatic({ ...input, unlessPaused: true });
    return true;
  } catch (error) {
    if (!(error instanceof ConflictError || error instanceof NotFoundError)) throw error;
    console.log(`[automations] auto-reply not sent in conversation ${input.conversationId}: ${error.name}`);
    return false;
  }
}

/** What the sink does with a decision (D3, D4, D6). Every send's key holds the chat and the buyer's message, so a drain handing it again sends once. */
async function act(orgId: string, fact: Inbound, decided: Decided, now: Date): Promise<void> {
  const { conversationId, decision, settings, sources } = decided;
  const key = (what: string) => replyKey(conversationId, fact.messageId, what);
  switch (decision.kind) {
    case AUTO_DECISION.ANSWER: {
      const question = settings.questions.find((q) => q.id === decision.question);
      const text = question && answerFor(question, sources);
      if (text) await sendOrDrop({ orgId, conversationId, key: key("answer"), text });
      return;
    }
    case AUTO_DECISION.HANDOVER: {
      // Marked first: a buyer who is not told still reaches a person (R6).
      await inboxWaiting.markNeedsYou(conversationId, decision.reason === HANDOVER_REASON.ASKED ? NEEDS_YOU_REASON.HANDOVER : NEEDS_YOU_REASON.UNANSWERABLE, now);
      const { hours } = await messagingSettingsService.get(orgId);
      await sendOrDrop({ orgId, conversationId, key: key("handover"), text: handoverText(openingOf(hours, now)) });
      return;
    }
    case AUTO_DECISION.GREET: {
      const { greetingDelaySeconds } = await messagingSettingsService.get(orgId);
      // A drain handing the first message again after its greeting went: no second "typing…".
      if (await inboxRead.hasAutomaticReply(orgId, key(GREET))) return;
      const dueAt = new Date(now.getTime() + greetingDelaySeconds * 1000);
      await autoReplyPendingRepository.clearStale(orgId, conversationId, now);
      const payload: AutoReplyGreetPayload = { orgId, conversationId, platform: fact.platform, messageId: fact.messageId, dueAt: dueAt.toISOString(), language: languageOf(fact.text) };
      const claimed = await prisma.$transaction(async (tx) => {
        if (!(await autoReplyPendingRepository.claim(tx, orgId, conversationId, dueAt))) return false;
        await enqueue(tx, autoReplyGreetSpec, payload, { startAfter: dueAt });
        return true;
      });
      if (claimed) await inboxSendService.typing(orgId, conversationId);
      return;
    }
    default:
      return;
  }
}

export const autoReplyService = {
  /** The settings page's view: no row is off, every reply pre-filled (Q1). */
  async settings(orgId: string): Promise<AutoReplySettingsDTO> {
    return toDto(await autoReplySettingsRepository.find(orgId));
  },

  /** A versioned save of whitelisted fields, with its audit entry (Invariant 4). A stale version is a conflict. */
  async save(orgId: string, actorId: string, input: unknown): Promise<AutoReplySettingsDTO> {
    const { version, enabled, greetingEn, greetingHi, parts, starterQuestions } = autoReplySettingsChange.parse(input);
    return prisma.$transaction(async (tx) => {
      // A save names only the parts it changed; the rest keep what the shop set (each question replaced whole).
      const merged = parts && mergeParts(readParts((await autoReplySettingsRepository.findIn(tx, orgId))?.parts), parts);
      const fields = { enabled, greetingEn, greetingHi, parts: merged as Prisma.InputJsonObject | undefined, starterQuestions };
      const row = await autoReplySettingsRepository.save(tx, orgId, version, fields);
      if (!row) throw new ConflictError("These settings changed since you opened them");
      await recordAdminActionIn(tx, { adminId: actorId, action: "AUTO_REPLIES_SAVED", resource: RESOURCE, resourceId: orgId, metadata: { enabled: row.enabled, version: row.version } });
      return toDto(row);
    });
  },

  /** What to do with one buyer's message (D2), once the inbox has stored it; null when replies are off or the shop's own account wrote it. */
  async decideFor(orgId: string, selfIds: readonly string[], fact: Inbound, now = new Date()): Promise<Decided | null> {
    // The shop's own account never gets an answer: no bot answers itself (hazard: a loop).
    if (selfIds.includes(fact.personKey)) return null;
    const settings = toDto(await autoReplySettingsRepository.find(orgId));
    // Off is the default for every shop (Q1): nothing to read, nothing to decide.
    if (!settings.enabled) return null;
    const context = await inboxRead.forAutomaticReply(orgId, fact.platform, fact.messageId, new Date(now.getTime() - HOUR));
    // The inbox's sink runs first (A-D7): a message it did not store will never appear.
    if (!context) throw new PermanentFactError("enquiry-autoreplies: the message is not in the inbox");
    const sources = await sourcesOf(orgId);
    const decision = decide({
      message: { text: fact.text, buttonPayload: fact.buttonPayload },
      conversation: {
        ...context,
        automaticInLastHour: context.automaticSince,
        greetingPending: await autoReplyPendingRepository.isPending(orgId, context.conversationId, now),
      },
      // A question the shop's settings cannot answer is never offered (R4, D4).
      settings: { enabled: settings.enabled, greetingOn: settings.greetingOn, offered: offeredQuestions(settings.questions, sources) },
      now,
    });
    return { conversationId: context.conversationId, decision, personName: context.personName, settings, sources };
  },

  /**
   * The greeting once its delay is out (D3): sent only if its pending row still stands, replies are still on and no
   * member answered meanwhile. The row goes after the send, so a retried job re-sends under the same key, once.
   */
  async greet(payload: AutoReplyGreetPayload, now = new Date()): Promise<boolean> {
    const { orgId, conversationId, messageId } = payload;
    const dueAt = new Date(payload.dueAt);
    if (!(await autoReplyPendingRepository.holds(conversationId, dueAt))) return false;
    const settings = toDto(await autoReplySettingsRepository.find(orgId));
    const context = await inboxRead.forAutomaticReply(orgId, payload.platform, messageId, new Date(now.getTime() - HOUR));
    // Handed to a person in the delay (Talk to the shop): "How can we help?" after that would be noise.
    const cancelled = !settings.enabled || !settings.greetingOn || !context || context.needsYou || (context.botPausedUntil !== null && context.botPausedUntil > now);
    let sent = false;
    if (!cancelled) {
      const [sources, { hours }] = await Promise.all([sourcesOf(orgId), messagingSettingsService.get(orgId)]);
      const opening = openingOf(hours, now);
      const text = greetingText({ greeting: settings.greeting, language: payload.language, personName: context.personName, shopName: sources.shopName, ...opening });
      sent = await sendOrDrop({ orgId, conversationId, key: replyKey(conversationId, messageId, GREET), text });
    }
    await autoReplyPendingRepository.release(conversationId, dueAt);
    return sent;
  },

  /** The `inbound-message` sink (D2): idempotent, since a drain may hand a message again and every send carries its key. */
  async messages(facts: ReadonlyArray<Inbound>): Promise<void> {
    const owners = await socialOwners.of([...new Set(facts.map((fact) => fact.connectionId))]);
    for (const fact of facts) {
      // A connection that does not exist is the inbox sink's to report; it ran first.
      const owner = owners.get(fact.connectionId);
      if (!owner) continue;
      const now = new Date();
      const decided = await this.decideFor(owner.orgId, owner.selfIds, fact, now);
      if (decided) await act(owner.orgId, fact, decided, now);
    }
  },
};
