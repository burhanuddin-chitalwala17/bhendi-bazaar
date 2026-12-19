import { CHANNEL, CHANNEL_KIND, CHANNEL_KINDS, type Channel } from "@server/shared/channels";

import { LISTING_PROBLEM } from "./channel-readiness.types";
import { answered } from "./fill-facts";
import { filterQuestions } from "./form-channels";
import { FACT_DECLARATIONS, parseStoredFacts, parseStoredMeasurements, type FactKey } from "./listing-facts";
import { SALE_ITEM, type SaleItem } from "@server/catalog/product-draft.types";
import { MEASURE_ANSWER, MINIMUM_ANSWER, QUESTION_SECTION, QUESTION_STEP, type ChatQuestion, type ListingQuestion, type MinimumQuestion, type QuestionSection } from "./listing-questions.types";
import type { ProductTypeRecord } from "./product-type.types";
import type { ChannelVerdict } from "./channel-readiness.service";

/** Which enabled marketplaces still call each fact compulsory, in display order (decisions Q41). */
export function marketplaceAsks(verdicts: readonly ChannelVerdict[]): Map<string, Channel[]> {
  const out = new Map<string, Channel[]>();
  for (const { channel, report } of verdicts) {
    if (CHANNEL_KINDS[channel] !== CHANNEL_KIND.MARKETPLACE) continue;
    for (const p of report.problems) {
      if (p.problem !== LISTING_PROBLEM.MISSING_FACT) continue;
      const asking = out.get(p.fact) ?? [];
      if (!asking.includes(channel)) out.set(p.fact, [...asking, channel]);
    }
  }
  return out;
}

interface QuestionInput {
  type: ProductTypeRecord;
  facts: unknown;
  measurements: unknown;
  asks: ReadonlyMap<string, readonly Channel[]>;
  options: Readonly<Record<string, ReadonlyArray<{ key: string; label: string }>>>;
}

interface Open {
  question: ListingQuestion;
  order: number;
  store: boolean;
  markets: number;
}

/**
 * Every unanswered fact and measure the type asks, with who asks it. `withType` keeps the ones nobody requires, which the
 * form's list drops ("a question the form cannot answer is no use to the shop") and the chat walks last (listing-chat D2).
 */
function openQuestions(input: QuestionInput, withType: boolean): Open[] {
  const { type, asks, options } = input;
  const { storeRequired } = filterQuestions(type.facts, type.measures, {}, []);
  const facts = parseStoredFacts(input.facts);
  const measurements = parseStoredMeasurements(input.measurements);

  const open: Open[] = [];
  const consider = (question: Omit<ListingQuestion, "section">, isAnswered: boolean) => {
    const store = question.askedBy[0] === CHANNEL.STORE;
    const markets = asks.get(question.key)?.length ?? 0;
    if (isAnswered || (!withType && !store && markets === 0)) return;
    const section: QuestionSection = store ? QUESTION_SECTION.REQUIRED : markets > 0 ? QUESTION_SECTION.MARKETPLACE : QUESTION_SECTION.TYPE;
    open.push({ question: { ...question, section }, order: open.length, store, markets });
  };
  const askedBy = (key: string, store: boolean): Channel[] => [...(store ? [CHANNEL.STORE] : []), ...(asks.get(key) ?? [])];

  for (const key of type.facts) {
    const declaration = FACT_DECLARATIONS[key as FactKey];
    if (!declaration) continue;
    consider(
      {
        key,
        label: type.factLabels[key] ?? declaration.label,
        answer: declaration.answer,
        unit: null,
        options: declaration.list ? (options[declaration.list] ?? []).map(({ key, label }) => ({ key, label })) : [],
        askedBy: askedBy(key, storeRequired.has(key)),
        step: QUESTION_STEP.DETAILS,
      },
      answered(facts[key]?.value),
    );
  }
  for (const measure of type.measures) {
    consider(
      {
        key: measure.key,
        label: measure.label,
        answer: MEASURE_ANSWER,
        unit: measure.unit,
        options: [],
        askedBy: askedBy(measure.key, storeRequired.has(measure.key)),
        step: QUESTION_STEP.DETAILS,
      },
      answered(measurements[measure.key]?.value),
    );
  }
  return open;
}

/** The open questions, ranked as D14 says; `filterQuestions` neither ranks nor drops answered ones, so this does.
 * Only what the type asks: a question the form cannot answer is no use to the shop. */
export function rankQuestions(input: QuestionInput): ListingQuestion[] {
  return openQuestions(input, false)
    .sort((a, b) => Number(b.store) - Number(a.store) || b.markets - a.markets || a.order - b.order)
    .map((entry) => entry.question);
}

/** The order the chat walks the sections in (listing-chat D2, Q2). */
const SECTION_ORDER: Record<QuestionSection, number> = {
  [QUESTION_SECTION.MINIMUM]: 0,
  [QUESTION_SECTION.REQUIRED]: 1,
  [QUESTION_SECTION.TYPE]: 2,
  [QUESTION_SECTION.MARKETPLACE]: 3,
};

/**
 * What a product still lacks of the sale minimum, as cards. "What is it?" (the category) comes first when it is missing,
 * so a product has its type before its numbers (programme Q45); the rest keep `saleMinimum`'s order.
 */
export function minimumQuestions(missing: readonly SaleItem[]): MinimumQuestion[] {
  const ordered = [...missing].sort((a, b) => Number(b === SALE_ITEM.CATEGORY) - Number(a === SALE_ITEM.CATEGORY));
  return ordered.map((key) => ({ key, answer: MINIMUM_ANSWER, unit: null, options: [], askedBy: [CHANNEL.STORE], step: QUESTION_STEP.DETAILS, section: QUESTION_SECTION.MINIMUM }));
}

/**
 * Every question the chat will ask, in the order it walks them: the minimum, then what Bhendi-Bazaar.Com requires of the type,
 * then the type's other facts, then each marketplace's, each in readiness order (listing-chat D2). With no type there are
 * only the minimum's items.
 */
export function chatQuestions(input: { missing: readonly SaleItem[]; type: QuestionInput | null }): ChatQuestion[] {
  const facts = input.type
    ? openQuestions(input.type, true).sort(
        (a, b) =>
          SECTION_ORDER[a.question.section] - SECTION_ORDER[b.question.section] ||
          (a.question.section === QUESTION_SECTION.MARKETPLACE ? b.markets - a.markets : 0) ||
          a.order - b.order,
      )
    : [];
  return [...minimumQuestions(input.missing), ...facts.map((entry) => entry.question)];
}
