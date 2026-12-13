import type { Prisma } from "@prisma/client";
import { messagingSettingsService } from "@server/campaigns/messaging-settings.service";
import { shopDetailsService } from "@server/catalog/shop-details.service";
import { conversationSources } from "@server/channels/conversation-source.service";
import { socialOwners } from "@server/channels/social-owners.service";
import { featureAccessService } from "@server/subscriptions/feature-access.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { inboxRead } from "@server/inbox/inbox-read.service";
import { inboxSendService } from "@server/inbox/inbox-send.service";
import { inboxWaiting } from "@server/inbox/inbox-waiting.service";
import { NEEDS_YOU_REASON, PRODUCT_CONTEXT_SOURCE } from "@server/inbox/inbox.types";
import { appUrl } from "@server/shared/app-url";
import { recordAdminActionIn } from "@server/shared/audit/audit.service";
import { ConflictError, NotFoundError } from "@server/shared/domain-error";
import { indiaToday } from "@server/shared/india-time";
import { enqueue } from "@server/shared/jobs";
import { prisma } from "@server/shared/prisma";
import { ROUTES } from "@server/shared/routes";
import { FACT_PLATFORMS, type FactOf } from "@server/shared/social-events/facts";
import { PermanentFactError } from "@server/shared/social-events/sinks";
import { AUTOMATIONS_COPY } from "./automations-copy";
import {
  answerFor,
  awayPreview,
  greetingButtons,
  greetingText,
  handoverText,
  hoursLine,
  languageOf,
  offeredQuestions,
  openingOf,
  sourceOf,
  starterButtons,
  type AnswerSources,
  type AutoButton,
} from "./auto-reply-answers";
import { autoReplyGreetSpec, starterQuestionsSpec, type AutoReplyGreetPayload } from "./auto-reply.job";
import { autoReplyPendingRepository } from "./auto-reply-pending.repository";
import { productAnswers } from "./product-answer.service";
import { asksAboutProduct } from "./product-answers";
import { decide, DEFAULT_KEYWORDS } from "./auto-reply-rules";
import { autoReplySettingsRepository, type AutoReplySettingsRow } from "./auto-reply-settings.repository";
import {
  autoReplyParts,
  autoReplySettingsChange,
  autoReplyTimingChange,
  autoReplyTry,
  AUTO_ANSWER_OUTCOME,
  AUTO_DECISION,
  HANDOVER_REASON,
  GREETING_LANGUAGE,
  QUESTIONS,
  type AutoDecision,
  type AutoReplyParts,
  type AutoRepliesTabDTO,
  type AutoReplySettingsDTO,
  type ProductQuestionsStripDTO,
  type AutoReplyTryDTO,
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
    products: change.products ?? stored.products,
    questions: { ...stored.questions, ...change.questions },
  };
}

function toDto(row: AutoReplySettingsRow | null): AutoReplySettingsDTO {
  const parts = readParts(row?.parts);
  return {
    enabled: row?.enabled ?? false,
    greeting: { en: row?.greetingEn ?? AUTOMATIONS_COPY.greetingEn, hi: row?.greetingHi ?? AUTOMATIONS_COPY.greetingHi },
    greetingOn: parts.greeting?.enabled ?? true,
    productsOn: parts.products?.enabled ?? true,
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

/** What the message is about (product-answers D1, D2, D4): the one product in view, or which-one's candidates. */
async function productInView(orgId: string, fact: Inbound, conversationId: string, remembered: readonly string[], now: Date) {
  // What this message names replaces what the chat was about (D1); one product only is answered, never a guess among several (Q1).
  const reference = await productAnswers.referenceOf(orgId, fact);
  if (reference) await productAnswers.remember(orgId, conversationId, reference, now);
  const inView = reference?.productIds ?? remembered;
  const asked = asksAboutProduct(fact.text);
  // With none or several in view, the products which-one would offer (D4); never read for a message that asks nothing.
  const candidates = asked && inView.length !== 1 ? await productAnswers.whichOne(orgId, fact.text, inView) : [];
  return { asked, productId: inView.length === 1 ? inView[0] : null, candidates };
}

const GREET = "greet";
const ANSWER = "answer";
const HANDOVER = "handover";
const PRODUCT = "product";
const WHICH_ONE = "which";
/** Decisions that count a product question themselves, or answer a common one instead. */
const ANSWERS_A_PRODUCT = new Set<string>([AUTO_DECISION.PRODUCT, AUTO_DECISION.WHICH_ONE, AUTO_DECISION.BACK_IN_STOCK, AUTO_DECISION.ANSWER]);
const BACK_IN_STOCK = "back-in-stock";
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const STARTER_PUSH_ATTEMPTS = 3;
const [INSTAGRAM, WHATSAPP] = FACT_PLATFORMS;
async function weekCounts(orgId: string, now: Date): Promise<AutoRepliesTabDTO["week"]> {
  const counts = await inboxRead.automaticReplyCounts(orgId, [GREET, ANSWER, HANDOVER], new Date(now.getTime() - WEEK));
  return { answered: counts[GREET] + counts[ANSWER], handedOver: counts[HANDOVER] };
}

const replyKey = (conversationId: string, messageId: string, what: string) => `${conversationId}:${messageId}:${what}`;
/** One per chat, not per message: the inbox's dedupe then refuses a second greeting even if a lost job's row went stale (Q17). */
const greetKey = (conversationId: string) => `${conversationId}:${GREET}`;

interface Decided {
  conversationId: string;
  /** The message asked about a product's price, stock or size (product-answers D2). */
  askedProduct: boolean;
  decision: AutoDecision;
  personName: string | null;
  settings: AutoReplySettingsDTO;
  sources: AnswerSources;
}

/** An automatic send the inbox refuses (a member replied meanwhile, the window shut, the platform not built) is dropped, never retried: a late answer is worse than none. */
async function sendOrDrop(input: { orgId: string; conversationId: string; key: string; text: string; buttons?: AutoButton[] }): Promise<boolean> {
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
      if (text) await sendOrDrop({ orgId, conversationId, key: key(ANSWER), text });
      return;
    }
    case AUTO_DECISION.PRODUCT: {
      // Counted on every pass, so a crash between the send and the count is mended by the drain's replay (D6).
      const counted = async (sent: boolean) => {
        if (decision.tapped) await productAnswers.countTap(orgId, conversationId, now);
        else await productAnswers.count(orgId, conversationId, fact.messageId, sent ? AUTO_ANSWER_OUTCOME.ANSWERED : AUTO_ANSWER_OUTCOME.NOT_ANSWERED, now);
      };
      // A drain handing the message again after its answer went makes no second checkout link.
      if (await inboxRead.hasAutomaticReply(orgId, key(PRODUCT))) return await counted(true);
      const reply = await productAnswers.answer(orgId, decision.productId, key(PRODUCT));
      // A product no longer sold has nothing true to say: a person answers (product-answers R6).
      if (!reply) {
        if (!decision.tapped) await counted(false);
        return await act(orgId, fact, { ...decided, decision: { kind: AUTO_DECISION.HANDOVER, reason: HANDOVER_REASON.UNMATCHED } }, now);
      }
      // The buyer picked it from which-one (D4): the chat is now about it.
      if (decision.tapped) await productAnswers.remember(orgId, conversationId, { productIds: [decision.productId], source: PRODUCT_CONTEXT_SOURCE.PICKED }, now);
      const sent = await sendOrDrop({ orgId, conversationId, key: key(PRODUCT), text: reply.text, buttons: reply.buttons });
      // A tap the inbox refused leaves its question open rather than counting it answered.
      if (sent || !decision.tapped) await counted(sent);
      return;
    }
    case AUTO_DECISION.WHICH_ONE: {
      const reply = await productAnswers.whichOneReply(orgId, decision.productIds);
      // The products went between the decision and now: nothing to offer, so a person answers.
      if (!reply) {
        await productAnswers.count(orgId, conversationId, fact.messageId, AUTO_ANSWER_OUTCOME.NOT_ANSWERED, now);
        return await act(orgId, fact, { ...decided, decision: { kind: AUTO_DECISION.HANDOVER, reason: HANDOVER_REASON.UNMATCHED } }, now);
      }
      const sent = await sendOrDrop({ orgId, conversationId, key: key(WHICH_ONE), text: reply.text, buttons: reply.buttons });
      await productAnswers.count(orgId, conversationId, fact.messageId, sent ? AUTO_ANSWER_OUTCOME.ASKED_WHICH : AUTO_ANSWER_OUTCOME.NOT_ANSWERED, now);
      return;
    }
    case AUTO_DECISION.BACK_IN_STOCK: {
      // A product that is not the shop's, or no longer listed, keeps nothing and is a person's to answer.
      if (!(await productAnswers.requestBackInStock(orgId, fact, decision.productId))) {
        return await act(orgId, fact, { ...decided, decision: { kind: AUTO_DECISION.HANDOVER, reason: HANDOVER_REASON.UNMATCHED } }, now);
      }
      await sendOrDrop({ orgId, conversationId, key: key(BACK_IN_STOCK), text: AUTOMATIONS_COPY.backInStockKept });
      return;
    }
    case AUTO_DECISION.HANDOVER: {
      // Marked first: a buyer who is not told still reaches a person (R6).
      await inboxWaiting.markNeedsYou(conversationId, decision.reason === HANDOVER_REASON.ASKED ? NEEDS_YOU_REASON.HANDOVER : NEEDS_YOU_REASON.UNANSWERABLE, now);
      const { hours } = await messagingSettingsService.get(orgId);
      await sendOrDrop({ orgId, conversationId, key: key(HANDOVER), text: handoverText(openingOf(hours, now)) });
      return;
    }
    case AUTO_DECISION.GREET: {
      const { greetingDelaySeconds } = await messagingSettingsService.get(orgId);
      // The chat was greeted already (a drain handing it again, or an older message arriving late): no second "typing…".
      if (await inboxRead.hasAutomaticReply(orgId, greetKey(conversationId))) return;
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
      // Any save may change which starter questions can be answered; the job reads the settings as they stand when it runs.
      await enqueue(tx, starterQuestionsSpec, { orgId });
      return toDto(row);
    });
  },

  /** The greeting's wait and the pause after a member replies, kept on Messaging settings (Q7); only the chips' values (Q12). */
  async saveTiming(orgId: string, actorId: string, input: unknown): Promise<AutoRepliesTabDTO> {
    const change = autoReplyTimingChange.parse(input);
    const { howOftenDay, howOftenWeek, greetingDelaySeconds, botPauseHours, alertsPerProductPerDay } = await messagingSettingsService.get(orgId);
    await messagingSettingsService.setAdvanced(orgId, actorId, {
      howOftenDay,
      howOftenWeek,
      alertsPerProductPerDay,
      greetingDelaySeconds: change.greetingDelaySeconds ?? greetingDelaySeconds,
      botPauseHours: change.botPauseHours ?? botPauseHours,
    });
    return this.tab(orgId);
  },

  /**
   * The Inbox's daily strip (product-answers ux.md, R7): yesterday's India-day counts. Null while replies or product
   * answers are off, or the day has none ("First use", "Off").
   */
  async productStrip(orgId: string, now = new Date()): Promise<ProductQuestionsStripDTO | null> {
    const settings = await this.settings(orgId);
    if (!settings.enabled || !settings.productsOn) return null;
    const day = indiaToday(new Date(now.getTime() - DAY));
    const counts = await productAnswers.counts(orgId, day);
    return counts.questions > 0 ? { day, ...counts } : null;
  },

  /** Home's "answered automatically this week" (social-home D1): the tab's own figure, read alone. */
  async answeredThisWeek(orgId: string, now = new Date()): Promise<number> {
    return (await weekCounts(orgId, now)).answered;
  },

  /** The Auto-replies tab (ux.md): every answer drawn live, the greeting as a buyer sees it, the week's figures. */
  async tab(orgId: string, now = new Date()): Promise<AutoRepliesTabDTO> {
    const [settings, sources, messaging, platforms, week] = await Promise.all([
      this.settings(orgId),
      sourcesOf(orgId),
      messagingSettingsService.get(orgId),
      socialOwners.platformsOf(orgId),
      weekCounts(orgId, now),
    ]);
    const connected = (platform: string) => platforms.some((p) => p.platform === platform && p.connected);
    const text = greetingText({ greeting: settings.greeting, language: GREETING_LANGUAGE.EN, personName: null, shopName: sources.shopName, open: true, from: null });
    return {
      settings,
      questions: settings.questions.map((q) => ({ ...q, source: sourceOf(q.id), answer: answerFor(q, sources) })),
      preview: { text, buttons: greetingButtons(offeredQuestions(settings.questions, sources)) },
      hoursLine: hoursLine(messaging.hours),
      awayLine: awayPreview(messaging.hours),
      greetingDelaySeconds: messaging.greetingDelaySeconds,
      botPauseHours: messaging.botPauseHours,
      connected: { instagram: connected(INSTAGRAM), whatsapp: connected(WHATSAPP) },
      week,
    };
  },

  /**
   * Try it (D8): what the replies would say to a typed message or a tapped button, nothing sent. Answers as if
   * replies were on, so a shop sees them before it turns them on (ux journey 8).
   */
  async tryIt(orgId: string, input: unknown, now = new Date()): Promise<AutoReplyTryDTO> {
    const { text, button, first, handedOver } = autoReplyTry.parse(input);
    const [settings, sources, messaging] = await Promise.all([this.settings(orgId), sourcesOf(orgId), messagingSettingsService.get(orgId)]);
    const offered = offeredQuestions(settings.questions, sources);
    const decision = decide({
      message: { text, buttonPayload: button },
      conversation: { isDm: true, firstFromPerson: first, botPausedUntil: null, needsYou: handedOver, greetingPending: false, automaticInLastHour: 0 },
      settings: { enabled: true, greetingOn: settings.greetingOn, offered },
      now,
    });
    const opening = openingOf(messaging.hours, now);
    const none: AutoReplyTryDTO = { replies: [], waitSeconds: null, handedOver };
    switch (decision.kind) {
      case AUTO_DECISION.GREET: {
        const greeting = greetingText({ greeting: settings.greeting, language: languageOf(text), personName: null, shopName: sources.shopName, ...opening });
        return { replies: [{ text: greeting, buttons: greetingButtons(offered) }], waitSeconds: messaging.greetingDelaySeconds || null, handedOver };
      }
      case AUTO_DECISION.ANSWER: {
        const question = settings.questions.find((q) => q.id === decision.question);
        const answer = question && answerFor(question, sources);
        return answer ? { replies: [{ text: answer, buttons: [] }], waitSeconds: null, handedOver } : none;
      }
      case AUTO_DECISION.HANDOVER:
        return { replies: [{ text: handoverText(opening), buttons: [] }], waitSeconds: null, handedOver: true };
      default:
        return none;
    }
  },

  /**
   * The starter questions on every connected profile that shows them (D7, R8): the picked ones that can be answered
   * now, none while replies are off or Social selling is not held. Read at run time, so the newest save wins.
   */
  async pushStarterQuestions(orgId: string): Promise<number> {
    let set = 0;
    for (let attempt = 0; attempt < STARTER_PUSH_ATTEMPTS; attempt++) {
      const [settings, sources, allowed] = await Promise.all([this.settings(orgId), sourcesOf(orgId), featureAccessService.can(orgId, FEATURE.SOCIAL_SELLING)]);
      const items = starterButtons({ enabled: allowed && settings.enabled, picked: settings.starterQuestions, offered: offeredQuestions(settings.questions, sources) });
      set = await conversationSources.setStarterQuestions(orgId, items);
      // Two runs may overlap (the queue runs two per shop): one that read an older save sets again once its call
      // has landed, so whichever finishes last has set the newest list (Q11).
      if ((await this.settings(orgId)).version === settings.version) return set;
    }
    return set;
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
    const product = settings.productsOn ? await productInView(orgId, fact, context.conversationId, context.productContext?.productIds ?? [], now) : undefined;
    const decision = decide({
      message: { text: fact.text, buttonPayload: fact.buttonPayload },
      conversation: {
        ...context,
        automaticInLastHour: context.automaticSince,
        greetingPending: await autoReplyPendingRepository.isPending(orgId, context.conversationId, now),
      },
      // A question the shop's settings cannot answer is never offered (R4, D4).
      settings: { enabled: settings.enabled, greetingOn: settings.greetingOn, offered: offeredQuestions(settings.questions, sources) },
      // Switched off, product questions are not read at all: no card, no which-one, no count (product-answers ux.md "Switch").
      product,
      now,
    });
    // A public comment is comment-to-DM's to answer, never a product question here (D6, Q8).
    return { conversationId: context.conversationId, askedProduct: (product?.asked ?? false) && context.isDm, decision, personName: context.personName, settings, sources };
  },

  /**
   * The greeting once its delay is out (D3): sent only if its pending row still stands, replies are still on and no
   * member answered meanwhile. The row settles after the send, so a retried job re-sends under the same key, once.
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
      // Its buttons are the questions it can answer now, and always a person (R3, R6).
      const buttons = greetingButtons(offeredQuestions(settings.questions, sources));
      sent = await sendOrDrop({ orgId, conversationId, key: greetKey(conversationId), text, buttons });
    }
    await autoReplyPendingRepository.settle(conversationId, dueAt, now);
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
      if (!decided) continue;
      // A product question nothing could answer (none in view, none to offer, a member on it) is still the shop's (D6, Q8).
      if (decided.askedProduct && !ANSWERS_A_PRODUCT.has(decided.decision.kind)) {
        await productAnswers.count(owner.orgId, decided.conversationId, fact.messageId, AUTO_ANSWER_OUTCOME.NOT_ANSWERED, now);
      }
      await act(owner.orgId, fact, decided, now);
    }
  },
};
