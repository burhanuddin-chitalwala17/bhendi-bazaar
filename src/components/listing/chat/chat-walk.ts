import { MINIMUM_ANSWER, QUESTION_SECTION, type ChatQuestion, type ListingQuestion, type MinimumQuestion } from "@server/listing/listing-questions.types";
import { SALE_ITEM, type SaleItem } from "@server/catalog/product-draft.types";
import { CHAT_SET_KIND, type ChatSetInput } from "@server/listing/chat/chat.types";
import type { CardWork } from "@/lib/offline/draft-store";
import { QUESTION_COPY } from "@/components/listing/question-copy";
import type { CardQuestion } from "@/components/listing/QuestionCard";
import { factWords } from "./chat-lines";

/** The items of the sale minimum the numbers card asks (C5, D7). */
export const NUMBERS_ITEMS: readonly SaleItem[] = [SALE_ITEM.PRICE, SALE_ITEM.STOCK, SALE_ITEM.WEIGHT];

export const isMinimum = (question: ChatQuestion): question is MinimumQuestion => question.answer === MINIMUM_ANSWER;

/** What the chat asks first: the sale minimum's open items in their order (category leads, programme Q45). */
export function minimumItems(questions: readonly ChatQuestion[]): SaleItem[] {
  return questions.filter(isMinimum).map((question) => question.key);
}

/** Two cards walk questions the same way: the product's own, and "For the marketplaces" (C8), each holding its own picks. */
export const CARD_PART = { ANSWERS: "answers", MARKETPLACE: "marketplace" } as const;
export type CardPart = (typeof CARD_PART)[keyof typeof CARD_PART];

/**
 * The questions the dots count: Bhendi-Bazaar.Com's required facts, then the type's others (D2); with `part` MARKETPLACE, the ones
 * only a connected marketplace asks (C8). What was marked "Not sure" on an earlier card is not asked again.
 */
export function walkQuestions(questions: readonly ChatQuestion[], muted: readonly string[], part: CardPart = CARD_PART.ANSWERS): ListingQuestion[] {
  const market = part === CARD_PART.MARKETPLACE;
  return questions.filter(
    (question): question is ListingQuestion => !isMinimum(question) && (question.section === QUESTION_SECTION.MARKETPLACE) === market && !muted.includes(question.key),
  );
}

export const asCardQuestion = (question: ListingQuestion): CardQuestion => ({ key: question.key, label: question.label, answer: question.answer, unit: question.unit, options: question.options });

/** Where the card opens: the first question with no pick, skip or "Not sure" yet; past the last, the review. */
export function firstOpenIndex(walk: readonly ListingQuestion[], work: CardWork): number {
  const at = walk.findIndex((q) => !(q.key in work.answers) && !work.skipped.includes(q.key) && !work.notSure.includes(q.key));
  return at === -1 ? walk.length : at;
}

/** Picks for questions still open, in the walk's order: a question answered elsewhere meanwhile drops out (C4 Stale). */
export function picksOf(walk: readonly ListingQuestion[], work: CardWork): Record<string, string | number | boolean> {
  return Object.fromEntries(walk.filter((q) => q.key in work.answers).map((q) => [q.key, work.answers[q.key]]));
}

export const picksCount = (walk: readonly ListingQuestion[], work: CardWork): number => Object.keys(picksOf(walk, work)).length;

/** The set Save answers sends (D3): taps only, so no source; the version is the device's at the moment it goes. */
export function setOfPicks(walk: readonly ListingQuestion[], work: CardWork, setId: string): Omit<ChatSetInput, "seenVersion"> {
  const answers = picksOf(walk, work);
  // A typed answer the shop confirmed names the read it came from, so the server can call it the assistant's; a tap names nothing.
  const sources = Object.fromEntries(Object.keys(answers).filter((key) => work.asks?.[key]).map((key) => [key, { askId: work.asks![key] }]));
  return { setId, setKind: CHAT_SET_KIND.ANSWERS, answers, ...(Object.keys(sources).length > 0 ? { sources } : {}) };
}

/** What an answer reads as in the review list. */
export function answerWords(question: ListingQuestion, value: string | number | boolean): string {
  if (question.answer === "choice") return question.options.find((o) => o.key === value)?.label ?? String(value);
  if (question.answer === "boolean") return value === true ? QUESTION_COPY.yes : QUESTION_COPY.no;
  return question.unit ? `${value} ${question.unit}` : String(value);
}

/** Questions the last visit asked that are open no longer, without a pick of ours: the form answered them (C10 Stale). */
export function answeredInForm(seen: readonly string[], questions: readonly ChatQuestion[], work: CardWork): string[] {
  const open = new Set<string>(questions.map((q) => q.key));
  return seen.filter((key) => !open.has(key) && !(key in work.answers) && !work.skipped.includes(key) && !work.notSure.includes(key));
}

/** "fabric, fit": the words for those keys, from the questions last held. */
export function formAnswerWords(keys: readonly string[], asked: readonly ChatQuestion[]): string {
  return keys.map((key) => factWords(key, asked)).join(", ");
}
