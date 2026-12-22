/**
 * What a note's heard numbers become as rows to check (voice-input V4, D6, Q9, Q18). Pure: only the shop's Yes ever fills a field.
 * Each test name carries the acceptance id or decision it closes.
 */
import { describe, expect, it } from "vitest";
import type { HeardNumber } from "@server/content/voice/voice.types";
import { HEARD, rowsFromHeard, valueFor } from "@/components/listing/voice/heard-numbers";

const heard = (kind: HeardNumber["kind"], amount: string, extra: Partial<HeardNumber> = {}): HeardNumber => ({ kind, amount, unit: null, perSet: null, ...extra });

describe("rowsFromHeard (A5, Q18)", () => {
  it("'price dedh sau' heard as 150 is one price row of 150 rupees (A5)", () => {
    expect(rowsFromHeard([heard("price", "150")]).rows).toEqual([{ kind: HEARD.PRICE, figure: 150, count: null }]);
  });

  it("price, stock and packed weight are up to three rows, in that order, weight in grams (V4 Many items)", () => {
    const { rows } = rowsFromHeard([heard("weight", "0.5", { unit: "kg" }), heard("stock", "12"), heard("price", "299")]);
    expect(rows.map((r) => [r.kind, r.figure])).toEqual([[HEARD.PRICE, 299], [HEARD.STOCK, 12], [HEARD.WEIGHT, 500]]);
  });

  it("two different prices make no price row, and say both (V4 Many items, Q9)", () => {
    const out = rowsFromHeard([heard("price", "150"), heard("price", "500")]);
    expect(out.rows).toEqual([]);
    expect(out.twoPrices).toEqual([150, 500]);
  });

  it("the same price heard twice is one price", () => {
    const out = rowsFromHeard([heard("price", "150"), heard("price", "150")]);
    expect(out.rows).toHaveLength(1);
    expect(out.twoPrices).toBeNull();
  });

  it("a price for a set keeps the figure as said and the count beside it, never divided (Q16)", () => {
    expect(rowsFromHeard([heard("price", "500", { perSet: 3 })]).rows[0]).toEqual({ kind: HEARD.PRICE, figure: 500, count: 3 });
  });

  it("a figure that is not a number is dropped, so nothing is invented (programme Q18)", () => {
    expect(rowsFromHeard([heard("price", "abc"), heard("stock", "-2"), heard("weight", "0")]).rows).toEqual([]);
  });

  it("an MRP is not a field of this form, so it is left out", () => {
    expect(rowsFromHeard([heard("mrp", "999")]).rows).toEqual([]);
  });

  it("two different stocks are ambiguous and give no row", () => {
    expect(rowsFromHeard([heard("stock", "5"), heard("stock", "9")]).rows).toEqual([]);
  });
});

describe("valueFor (what Yes writes)", () => {
  it("weight is written in kilograms because the form's field is", () => {
    expect(valueFor({ kind: HEARD.WEIGHT, figure: 500, count: null })).toBe(0.5);
  });
  it("price and stock are written as heard", () => {
    expect(valueFor({ kind: HEARD.PRICE, figure: 150, count: null })).toBe(150);
    expect(valueFor({ kind: HEARD.STOCK, figure: 12, count: null })).toBe(12);
  });
});
