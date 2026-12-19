/** listing-drafts U9 (D14): the question share at Put on sale and the saved query's shape. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { questionShare } from "@server/listing/product-measure";
import { MADE_AS } from "@server/listing/product-measure.types";

const type = { facts: ["colour", "material", "pattern"], measures: [{ key: "length", label: "Length", unit: "cm", required: false }] } as never;

describe("questionShare: what the shop answered itself (spec R12, M3)", () => {
  it("counts only answers the product holds as its own (spec A11)", () => {
    const facts = { colour: { value: "Black", origin: "product" }, material: { value: "Crepe", origin: "brand" }, pattern: { value: "Plain", origin: "marketplace" } };
    const measurements = { length: { value: 54, origin: "product" } };
    expect(questionShare(type, facts, measurements)).toEqual({ questionsAsked: 4, answeredByProduct: 2 });
  });

  it("a blank answer is not an answer, and a type with no questions asks none (spec A11)", () => {
    expect(questionShare(type, { colour: { value: "  ", origin: "product" } }, {})).toEqual({ questionsAsked: 4, answeredByProduct: 0 });
    expect(questionShare(null, {}, {})).toEqual({ questionsAsked: 0, answeredByProduct: 0 });
  });
});

describe("how a product was made is a closed set declared once (spec R12)", () => {
  it("holds the eight ways TRD D14 names", () => {
    expect(Object.values(MADE_AS).sort()).toEqual(["BEFORE_DRAFTS", "BULK", "CHAT", "COPY", "FORM", "MARKETPLACE", "SPREADSHEET", "TEAM"]);
  });
});

describe("the saved query (programme Q25)", () => {
  const sql = readFileSync("queries/ai-listing-measures.sql", "utf8");
  it("is read-only and answers M1, M2, M3, M4, M5, M6, M8, M9 and the run length (spec R12)", () => {
    expect(sql).toMatch(/BEGIN READ ONLY;/);
    for (const measure of ["'M1'", "'M2'", "'M3'", "'M4'", "'M4 batch'", "'M6 bulk'", "'M5'", "'M6'", "'M8'", "'M9 calls'", "'M9 shops at a limit'", "'run length'"]) expect(sql).toContain(measure);
    expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE)\b\s/i);
  });
});
