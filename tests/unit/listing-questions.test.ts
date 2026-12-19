/**
 * The questions' ranking and dropping (ai-listing-assist D14; R7, Q17, decisions Q41). Pure: the
 * service's reads are in tests/integration/listing-questions.test.ts.
 */
import { describe, expect, it } from "vitest";

import { CHANNEL, type Channel } from "@server/shared/channels";
import { LISTING_PROBLEM, LISTING_READINESS } from "@server/listing/channel-readiness.types";
import { FACT, MEASURE, ORIGIN, UNIT, type FactKey } from "@server/listing/listing-facts";
import { marketplaceAsks, rankQuestions } from "@server/listing/listing-questions";
import { MEASURE_ANSWER, QUESTION_STEP } from "@server/listing/listing-questions.types";
import type { ProductTypeRecord } from "@server/listing/product-type.types";

const TYPE: ProductTypeRecord = {
  key: "kurta",
  label: "Kurta",
  facts: [FACT.COLOUR, FACT.PATTERN, FACT.MATERIAL, FACT.OCCASION],
  measures: [
    { key: MEASURE.LENGTH, label: "Length", unit: UNIT.INCH, required: false },
    { key: MEASURE.BUST, label: "Bust", unit: UNIT.INCH, required: true },
  ],
  variantAxis: [],
  kinds: [],
  factLabels: { [FACT.MATERIAL]: "Fabric" },
  labelFrom: [],
  labelScale: null,
};

const missing = (channel: Channel, ...facts: FactKey[]) => ({
  channel,
  report: {
    state: LISTING_READINESS.INCOMPLETE,
    theirCategory: "X",
    problems: facts.map((fact) => ({ problem: LISTING_PROBLEM.MISSING_FACT, fact, theirAttribute: fact as string })),
  },
});

const rank = (asks: Map<string, Channel[]>, facts: unknown = {}, measurements: unknown = {}) =>
  rankQuestions({ type: TYPE, facts, measurements, asks, options: { colour: [{ key: "black", label: "Black" }] } });

describe("listing questions (ai-listing-assist D14)", () => {
  it("ranks the store's required first, then by how many marketplaces ask, then the type's order (spec R7, A8)", () => {
    const asks = new Map<string, Channel[]>([
      [FACT.PATTERN, [CHANNEL.AMAZON]],
      [FACT.MATERIAL, [CHANNEL.AMAZON, CHANNEL.FLIPKART]],
      [FACT.COLOUR, [CHANNEL.MEESHO]],
    ]);
    expect(rank(asks).map((q) => q.key)).toEqual([MEASURE.BUST, FACT.MATERIAL, FACT.COLOUR, FACT.PATTERN]);
  });

  it("drops a question already answered, fact or measure (spec R7)", () => {
    const asks = new Map<string, Channel[]>([[FACT.MATERIAL, [CHANNEL.AMAZON]]]);
    const out = rank(
      asks,
      { [FACT.MATERIAL]: { value: "cotton", origin: ORIGIN.PRODUCT } },
      { [MEASURE.BUST]: { value: 38, origin: ORIGIN.PRODUCT } },
    );
    expect(out).toEqual([]);
  });

  it("a blank answer is still open", () => {
    const out = rank(new Map(), {}, { [MEASURE.BUST]: { value: Number.NaN, origin: ORIGIN.PRODUCT } });
    expect(out.map((q) => q.key)).toEqual([MEASURE.BUST]);
  });

  it("one card per fact, naming every place that asks, in the type's words with its permitted answers (D14)", () => {
    const asks = marketplaceAsks([missing(CHANNEL.AMAZON, FACT.COLOUR), missing(CHANNEL.FLIPKART, FACT.COLOUR)]);
    const colour = rank(asks).find((q) => q.key === FACT.COLOUR);
    expect(colour).toEqual({
      section: "MARKETPLACE",
      key: FACT.COLOUR,
      label: "Colour",
      answer: "choice",
      unit: null,
      options: [{ key: "black", label: "Black" }],
      askedBy: [CHANNEL.AMAZON, CHANNEL.FLIPKART],
      step: QUESTION_STEP.DETAILS,
    });
    const material = rank(new Map([[FACT.MATERIAL, [CHANNEL.AMAZON]]])).find((q) => q.key === FACT.MATERIAL);
    expect(material?.label).toBe("Fabric");
    const bust = rank(new Map()).find((q) => q.key === MEASURE.BUST);
    expect(bust).toMatchObject({ answer: MEASURE_ANSWER, unit: UNIT.INCH, askedBy: [CHANNEL.STORE] });
  });

  it("asks nothing nobody requires, nor a fact the type does not ask (decisions Q41)", () => {
    const asks = new Map<string, Channel[]>([[FACT.CARE, [CHANNEL.AMAZON]]]);
    expect(rank(asks).map((q) => q.key)).toEqual([MEASURE.BUST]);
  });

  it("reads only marketplaces' compulsory facts: a shopfront or an optional fact is not a question (decisions Q41)", () => {
    const optional = {
      channel: CHANNEL.AMAZON,
      report: {
        state: LISTING_READINESS.WARNED,
        theirCategory: "X",
        problems: [{ problem: LISTING_PROBLEM.MISSING_OPTIONAL_FACT, fact: FACT.OCCASION, theirAttribute: "occasion" }],
      },
    };
    const asks = marketplaceAsks([missing(CHANNEL.GOOGLE, FACT.PATTERN), optional, missing(CHANNEL.MEESHO, FACT.PATTERN)]);
    expect([...asks.entries()]).toEqual([[FACT.PATTERN, [CHANNEL.MEESHO]]]);
  });
});
