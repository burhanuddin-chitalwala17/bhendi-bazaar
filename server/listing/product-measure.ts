import { answered } from "./fill-facts";
import { ORIGIN, parseStoredFacts, parseStoredMeasurements } from "./listing-facts";
import type { ProductTypeRecord } from "./product-type.types";
import type { QuestionShare } from "./product-measure.types";

/**
 * What the type asks and how much of it the shop answered itself (R12, M3). A brand's, a family's, the shop's defaults'
 * and a marketplace's answers are inherited, so they do not count as the shop's own.
 */
export function questionShare(type: Pick<ProductTypeRecord, "facts" | "measures"> | null, facts: unknown, measurements: unknown): QuestionShare {
  if (!type) return { questionsAsked: 0, answeredByProduct: 0 };
  const held = parseStoredFacts(facts);
  const measured = parseStoredMeasurements(measurements);
  const own = (entry: { value: unknown; origin: string } | undefined) => entry !== undefined && entry.origin === ORIGIN.PRODUCT && answered(entry.value as never);
  const answeredByProduct =
    type.facts.filter((key) => own(held[key])).length + type.measures.filter((m) => own(measured[m.key])).length;
  return { questionsAsked: type.facts.length + type.measures.length, answeredByProduct };
}

/** How many answers a copy brought with it (blank ones are none), so Put on sale can tell the shop's own from the copied. */
export const countCopied = (copied: { facts?: object; measurements?: object } | undefined): number =>
  Object.values({ ...copied?.facts, ...copied?.measurements }).filter((value) => value !== null && value !== undefined && value !== "").length;
