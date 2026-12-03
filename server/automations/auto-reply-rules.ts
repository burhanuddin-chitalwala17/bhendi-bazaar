import { tokensOf } from "./comment-rules";
import {
  AUTO_DECISION,
  BUTTON_PREFIX,
  HANDOVER_REASON,
  MAX_AUTOMATIC_PER_HOUR,
  QUESTION,
  QUESTIONS,
  QUIET_REASON,
  TALK_BUTTON,
  type AutoDecision,
  type QuestionId,
  type QuietReason,
} from "./auto-replies.types";

/** Pure rules of automatic replies (enquiry-autoreplies D2, D5): matching a message and deciding what to do. */

/** Defaults per question in English, Hindi and Hinglish (Q4); a shop's own list replaces them. Bare "order" and "where" are left out: "where is my order" is the shop's. */
export const DEFAULT_KEYWORDS: Readonly<Record<QuestionId, readonly string[]>> = {
  [QUESTION.COD]: ["cod", "cash on delivery", "cash", "pay on delivery", "kaish", "कैश", "नकद", "कैश ऑन डिलीवरी"],
  [QUESTION.RETURNS]: ["return", "returns", "exchange", "refund", "wapas", "wapsi", "badal", "वापसी", "वापस", "बदलना", "रिफंड"],
  [QUESTION.DELIVERY]: ["delivery", "deliver", "shipping", "courier", "dispatch", "kab milega", "kitne din", "डिलीवरी", "कब मिलेगा", "कितने दिन"],
  [QUESTION.WHERE]: ["address", "location", "where are you", "pickup", "kahan ho", "shop kahan", "kahan hai", "पता", "कहाँ", "कहां"],
  [QUESTION.HOW_TO_ORDER]: ["how to order", "how do i order", "place order", "order kaise", "kaise order", "buy", "purchase", "ऑर्डर कैसे", "कैसे खरीदें", "खरीदना"],
};

/** Whether the words hold the keyword's tokens, in order and next to each other: whole words only (D5). */
function holdsPhrase(words: readonly string[], keyword: string): boolean {
  const wanted = tokensOf(keyword);
  if (wanted.length === 0) return false;
  for (let i = 0; i + wanted.length <= words.length; i++) {
    if (wanted.every((token, j) => words[i + j] === token)) return true;
  }
  return false;
}

/** The first offered question whose keywords the message holds, in `QUESTIONS` order (R5). */
export function matchQuestion(text: string | null, offered: ReadonlyArray<{ id: QuestionId; keywords: readonly string[] }>): QuestionId | null {
  if (!text) return null;
  const words = tokensOf(text);
  const byId = new Map(offered.map((q) => [q.id, q.keywords]));
  for (const id of QUESTIONS) {
    const keywords = byId.get(id);
    if (keywords?.some((keyword) => holdsPhrase(words, keyword))) return id;
  }
  return null;
}

type Button = { talk: true } | { talk: false; question: QuestionId } | null;

/** A payload we sent on a button; anything else (a template's button, a stranger's) is not ours. */
export function buttonOf(payload: string | null): Button {
  if (!payload?.startsWith(BUTTON_PREFIX)) return null;
  if (payload === TALK_BUTTON) return { talk: true };
  const id = payload.slice(`${BUTTON_PREFIX}Q:`.length) as QuestionId;
  return payload.startsWith(`${BUTTON_PREFIX}Q:`) && QUESTIONS.includes(id) ? { talk: false, question: id } : null;
}

export interface DecideInput {
  message: { text: string | null; buttonPayload: string | null };
  conversation: {
    isDm: boolean;
    /** No earlier message from the person in this chat (R3). */
    firstFromPerson: boolean;
    botPausedUntil: Date | null;
    needsYou: boolean;
    greetingPending: boolean;
    automaticInLastHour: number;
  };
  settings: {
    enabled: boolean;
    greetingOn: boolean;
    /** Only the questions switched on and with an answer to give (R4): the rest are never offered. */
    offered: ReadonlyArray<{ id: QuestionId; keywords: readonly string[] }>;
  };
  /** A price, stock or size question (D2) and the one product the chat is about; absent where product answers do not run (Try it). */
  product?: { asked: boolean; productId: string | null };
  now: Date;
}

const quiet = (reason: QuietReason): AutoDecision => ({ kind: AUTO_DECISION.QUIET, reason });

/**
 * What to do with a buyer's message (D2). Quiet first (off, a comment thread, a member's pause, the loop
 * limit); then what the buyer asked for (a button, then words, then a product in view); then the greeting on a first message; else
 * the shop's, once.
 */
export function decide({ message, conversation, settings, product, now }: DecideInput): AutoDecision {
  if (!settings.enabled) return quiet(QUIET_REASON.OFF);
  if (!conversation.isDm) return quiet(QUIET_REASON.NOT_A_DM);
  if (conversation.botPausedUntil && conversation.botPausedUntil > now) return quiet(QUIET_REASON.PAUSED);
  if (conversation.automaticInLastHour >= MAX_AUTOMATIC_PER_HOUR) return quiet(QUIET_REASON.LOOP_LIMIT);

  const button = buttonOf(message.buttonPayload);
  // A person can always be reached (R6), whatever else is switched off.
  if (button?.talk) return { kind: AUTO_DECISION.HANDOVER, reason: HANDOVER_REASON.ASKED };
  const offered = new Set(settings.offered.map((q) => q.id));
  const asked = button && !button.talk && offered.has(button.question) ? button.question : matchQuestion(message.text, settings.offered);
  if (asked) return { kind: AUTO_DECISION.ANSWER, question: asked };
  // Only a product something concrete named (product-answers Q1): with none, nothing is guessed.
  if (product?.asked && product.productId) return { kind: AUTO_DECISION.PRODUCT, productId: product.productId };

  if (conversation.firstFromPerson && settings.greetingOn) return { kind: AUTO_DECISION.GREET };
  if (conversation.greetingPending) return quiet(QUIET_REASON.GREETING_PENDING);
  if (conversation.needsYou) return quiet(QUIET_REASON.HANDED_OVER);
  return { kind: AUTO_DECISION.HANDOVER, reason: HANDOVER_REASON.UNMATCHED };
}
