import { CHANNEL, CHANNEL_KIND, CHANNEL_KINDS, type Channel } from "@server/shared/channels";

import { LISTING_PROBLEM } from "./channel-readiness.types";
import { answered } from "./fill-facts";
import { filterQuestions } from "./form-channels";
import { FACT_DECLARATIONS, parseStoredFacts, parseStoredMeasurements, type FactKey } from "./listing-facts";
import { MEASURE_ANSWER, QUESTION_STEP, type ListingQuestion } from "./listing-questions.types";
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

/** The open questions, ranked as D14 says; `filterQuestions` neither ranks nor drops answered ones, so this does.
 * Only what the type asks: a question the form cannot answer is no use to the shop. */
export function rankQuestions(input: {
  type: ProductTypeRecord;
  facts: unknown;
  measurements: unknown;
  asks: ReadonlyMap<string, readonly Channel[]>;
  options: Readonly<Record<string, ReadonlyArray<{ key: string; label: string }>>>;
}): ListingQuestion[] {
  const { type, asks, options } = input;
  const { storeRequired } = filterQuestions(type.facts, type.measures, {}, []);
  const facts = parseStoredFacts(input.facts);
  const measurements = parseStoredMeasurements(input.measurements);

  const open: Array<{ question: ListingQuestion; order: number; store: boolean; markets: number }> = [];
  const consider = (question: ListingQuestion, isAnswered: boolean) => {
    const store = question.askedBy[0] === CHANNEL.STORE;
    const markets = asks.get(question.key)?.length ?? 0;
    if (isAnswered || (!store && markets === 0)) return;
    open.push({ question, order: open.length, store, markets });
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

  return open
    .sort((a, b) => Number(b.store) - Number(a.store) || b.markets - a.markets || a.order - b.order)
    .map((entry) => entry.question);
}
