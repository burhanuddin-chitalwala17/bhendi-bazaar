import { ANSWER } from "../listing-facts";
import { MEASURE_ANSWER, type ListingQuestion } from "../listing-questions.types";
import { CHANNEL } from "@server/shared/channels";
import { SALE_ITEM, type SaleItem } from "@server/catalog/product-draft.types";
import {
  CARDS_SHOWN, VALUE_FIELD,
  type BatchLastApplyDTO, type BatchQuestionCardDTO, type BatchValueCardDTO, type RowQuestionDTO,
} from "./batch.types";

/** Pure rules for the queue's cross-product cards (bulk-photo-drop D7, D8). No database, no model. */

/** One queue product as the cards see it. */
export interface CardProduct {
  productId: string;
  name: string | null;
  version: number;
  familyKey: string | null;
  questions: readonly ListingQuestion[];
  missing: readonly SaleItem[];
}

/** One row of the batch's answer log, as the cards read it. */
export interface AnswerLogEntry {
  id: string;
  kind: "APPLY" | "SKIP";
  factKey: string;
  answer: unknown;
  products: unknown;
  undoneAt: Date | null;
  createdAt: Date;
}

/** Two questions are the same card when they ask the same fact of the same kind with the same permitted answers (R7). */
const signature = (q: ListingQuestion) => `${q.key}|${q.answer}|${[...q.options.map((o) => o.key)].sort().join(",")}`;

/** The products' own questions, without the choices a card carries once. */
export const rowQuestionOf = ({ options: _options, step: _step, ...rest }: ListingQuestion): RowQuestionDTO => rest;

/** Who a "Not sure" took off the queue, by fact: a skip never undoes (D7). */
export function skipsOf(log: readonly AnswerLogEntry[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const entry of log) {
    if (entry.kind !== "SKIP") continue;
    const ids = out.get(entry.factKey) ?? new Set<string>();
    for (const p of Array.isArray(entry.products) ? (entry.products as Array<{ productId?: unknown }>) : []) if (typeof p.productId === "string") ids.add(p.productId);
    out.set(entry.factKey, ids);
  }
  return out;
}

/**
 * A card for every question asked of two or more products with the same permitted answers, ordered as readiness ranks
 * (Bhendi-Bazaar.Com's needs, then more marketplaces asking, then the order the products ask them in). A question one product
 * alone asks stays on its row (A9); a product a "Not sure" took off the card is not listed on it.
 */
export function buildCards(products: readonly CardProduct[], skips: ReadonlyMap<string, ReadonlySet<string>>): BatchQuestionCardDTO[] {
  const groups = new Map<string, { question: ListingQuestion; products: CardProduct[]; first: number }>();
  products.forEach((product, order) => {
    for (const question of product.questions) {
      if (skips.get(question.key)?.has(product.productId)) continue;
      const key = signature(question);
      const group = groups.get(key) ?? { question, products: [], first: order * 1000 + groups.size };
      group.products.push(product);
      groups.set(key, group);
    }
  });
  const store = (q: ListingQuestion) => Number(q.askedBy.includes(CHANNEL.STORE));
  const markets = (q: ListingQuestion) => q.askedBy.filter((c) => c !== CHANNEL.STORE).length;
  return [...groups.values()]
    .filter((g) => g.products.length >= 2)
    .sort((a, b) => store(b.question) - store(a.question) || markets(b.question) - markets(a.question) || a.first - b.first)
    .map(({ question, products: asked }) => ({
      key: question.key, label: question.label, answer: question.answer, unit: question.unit, options: question.options, askedBy: question.askedBy,
      products: asked.map((p) => ({ productId: p.productId, name: p.name, version: p.version })),
    }));
}

/** Price, stock or packed weight that two or more products still lack (B6): one card each, never suggested (R8). */
export function buildValueCards(products: readonly CardProduct[]): BatchValueCardDTO[] {
  const lacks: ReadonlyArray<[BatchValueCardDTO["field"], SaleItem]> = [
    [VALUE_FIELD.PRICE, SALE_ITEM.PRICE], [VALUE_FIELD.STOCK, SALE_ITEM.STOCK], [VALUE_FIELD.WEIGHT, SALE_ITEM.WEIGHT],
  ];
  return lacks.flatMap(([field, item]) => {
    const asked = products.filter((p) => p.missing.includes(item));
    return asked.length >= 2 ? [{ field, products: asked.map((p) => ({ productId: p.productId, name: p.name, version: p.version, familyKey: p.familyKey })) }] : [];
  });
}

/** The newest "Apply to these" of the batch while it has not been undone: the one Undo may name (D7, Q10). */
export function lastApplyOf(log: readonly AnswerLogEntry[]): BatchLastApplyDTO | null {
  const last = [...log].reverse().find((entry) => entry.kind === "APPLY");
  if (!last || last.undoneAt) return null;
  return { id: last.id, factKey: last.factKey, answer: last.answer, changed: Array.isArray(last.products) ? last.products.length : 0, createdAt: last.createdAt };
}

/** Whether `answer` is one this question can hold: a permitted choice, a text, a number, a yes or no, a positive measurement. */
export function answerFits(question: Pick<ListingQuestion, "answer" | "options">, answer: unknown): answer is string | number | boolean {
  switch (question.answer) {
    case ANSWER.CHOICE: return typeof answer === "string" && question.options.some((o) => o.key === answer);
    case ANSWER.TEXT: return typeof answer === "string" && answer.trim() !== "" && answer.length <= 200;
    case ANSWER.NUMBER: return typeof answer === "number" && Number.isFinite(answer);
    case ANSWER.BOOLEAN: return typeof answer === "boolean";
    case MEASURE_ANSWER: return typeof answer === "number" && Number.isFinite(answer) && answer > 0;
    default: return false;
  }
}

/** A stored answer entry, `{ value, origin }`. */
export type StoredAnswers = Record<string, { value?: unknown; origin?: string } | undefined>;
export type OwnAnswer = string | number | boolean;

/**
 * What a product must be sent so a save changes one answer and nothing else: the answers it gave itself, which the save
 * records as its own. A family's, a brand's or a default's are not sent, so the save fills them again from their level and
 * they keep their origin (D7). `key` is then set to `value`, or left out when `value` is null.
 */
export function ownAnswers(stored: StoredAnswers, key?: string, value?: OwnAnswer | null): Record<string, OwnAnswer> {
  const own: Record<string, OwnAnswer> = {};
  for (const [k, entry] of Object.entries(stored)) {
    if (k === key || !entry) continue;
    const v = entry.value;
    if ((entry.origin === "product" || entry.origin === "marketplace") && (typeof v === "string" || typeof v === "number" || typeof v === "boolean")) own[k] = v;
  }
  if (key !== undefined && value !== null && value !== undefined) own[key] = value;
  return own;
}

/** What to send to put an answer back: its own value when the shop had given it, else nothing, so a level fills it again (D7). */
export const restoredValue = (previous: { value: OwnAnswer; origin: string } | null): OwnAnswer | null =>
  previous && (previous.origin === "product" || previous.origin === "marketplace") ? previous.value : null;

/** The first `CARDS_SHOWN` cards and how many more wait behind "More questions ({n})". */
export const shownCards = <T>(cards: readonly T[]): { shown: T[]; more: number } => ({ shown: cards.slice(0, CARDS_SHOWN), more: Math.max(cards.length - CARDS_SHOWN, 0) });
