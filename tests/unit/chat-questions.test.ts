/**
 * The chat's walk: the sale minimum, then the type's questions by section (listing-chat D2; spec A2, R3, Q2).
 * Pure: the service's reads are in tests/integration/listing-chat.test.ts.
 */
import { describe, expect, it } from "vitest";

import { SALE_ITEM } from "@server/catalog/product-draft.types";
import { CHANNEL, type Channel } from "@server/shared/channels";
import { FACT, MEASURE, ORIGIN, UNIT } from "@server/listing/listing-facts";
import { chatQuestions, minimumQuestions } from "@server/listing/listing-questions";
import { QUESTION_SECTION } from "@server/listing/listing-questions.types";
import type { ProductTypeRecord } from "@server/listing/product-type.types";

const TYPE: ProductTypeRecord = {
  key: "kurta",
  label: "Kurta",
  facts: [FACT.COLOUR, FACT.PATTERN, FACT.MATERIAL, FACT.OCCASION],
  measures: [{ key: MEASURE.BUST, label: "Bust", unit: UNIT.INCH, required: true }],
  variantAxis: [],
  kinds: [],
  factLabels: {},
  labelFrom: [],
  labelScale: null,
};

const walk = (asks: Map<string, Channel[]>, missing = [] as Parameters<typeof chatQuestions>[0]["missing"], facts: unknown = {}) =>
  chatQuestions({ missing, type: { type: TYPE, facts, measurements: {}, asks, options: {} } });

describe("the chat walks the minimum, then required, then the type's, then the marketplaces' (spec A2, Q2)", () => {
  it("orders the sections and keeps a marketplace's ask after the type's own", () => {
    const asks = new Map<string, Channel[]>([
      [FACT.PATTERN, [CHANNEL.AMAZON]],
      [FACT.COLOUR, [CHANNEL.AMAZON, CHANNEL.FLIPKART]],
    ]);
    const out = walk(asks, [SALE_ITEM.NAME, SALE_ITEM.PRICE]);
    expect(out.map((q) => `${q.section}:${q.key}`)).toEqual([
      "MINIMUM:name",
      "MINIMUM:price",
      `REQUIRED:${MEASURE.BUST}`,
      `TYPE:${FACT.MATERIAL}`,
      `TYPE:${FACT.OCCASION}`,
      `MARKETPLACE:${FACT.COLOUR}`,
      `MARKETPLACE:${FACT.PATTERN}`,
    ]);
  });

  it("asks what the product is first, before its numbers, whatever order the minimum lists them (programme Q45)", () => {
    const out = minimumQuestions([SALE_ITEM.PHOTO, SALE_ITEM.PRICE, SALE_ITEM.CATEGORY, SALE_ITEM.STOCK]);
    expect(out.map((q) => q.key)).toEqual([SALE_ITEM.CATEGORY, SALE_ITEM.PHOTO, SALE_ITEM.PRICE, SALE_ITEM.STOCK]);
    expect(out.every((q) => q.section === QUESTION_SECTION.MINIMUM)).toBe(true);
  });

  it("with no type there are only the minimum's items, and a product with nothing left has no questions (R11)", () => {
    expect(chatQuestions({ missing: [SALE_ITEM.CATEGORY], type: null }).map((q) => q.key)).toEqual([SALE_ITEM.CATEGORY]);
    const answered = {
      [FACT.COLOUR]: { value: "red", origin: ORIGIN.PRODUCT },
      [FACT.PATTERN]: { value: "plain", origin: ORIGIN.PRODUCT },
      [FACT.MATERIAL]: { value: "cotton", origin: ORIGIN.PRODUCT },
      [FACT.OCCASION]: { value: "casual", origin: ORIGIN.PRODUCT },
    };
    const done = chatQuestions({ missing: [], type: { type: { ...TYPE, measures: [] }, facts: answered, measurements: {}, asks: new Map(), options: {} } });
    expect(done).toEqual([]);
  });

  it("a fact nobody requires is the type's, not dropped as the form's list drops it (D2)", () => {
    const out = walk(new Map());
    expect(out.filter((q) => q.section === QUESTION_SECTION.TYPE).map((q) => q.key)).toEqual([FACT.COLOUR, FACT.PATTERN, FACT.MATERIAL, FACT.OCCASION]);
  });
});
