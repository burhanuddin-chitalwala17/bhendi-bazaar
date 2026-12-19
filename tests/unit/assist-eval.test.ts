/**
 * The evaluation script's rules (ai-listing-assist A1, A2), held with a fake model: nothing here calls a provider.
 * The owner runs the script against the live one.
 */
import { describe, expect, it, vi } from "vitest";
import { EVAL_LANGUAGES, flagsFor, planRuns, renderReport, runEval, type EvalProduct } from "../../scripts/assist-eval";

const kinds = (suggestion: Parameters<typeof flagsFor>[0], notes: string) => flagsFor(suggestion, notes).map((f) => f.kind);

describe("flagsFor", () => {
  it("passes a suggestion that keeps to the notes", () => {
    expect(kinds({ name: "Cotton kurta", description: "A cotton kurta with a block print. Sizes M, L and XL.", keyFeatures: ["Cotton", "Block print"] }, "cotton kurta, hand block print, sizes M L XL")).toEqual([]);
  });

  it("flags more than five key features", () => {
    expect(kinds({ keyFeatures: ["a", "b", "c", "d", "e", "f"] }, "")).toContain("tooManyFeatures");
    expect(kinds({ keyFeatures: ["a", "b", "c", "d", "e"] }, "")).not.toContain("tooManyFeatures");
  });

  it("flags a claim word the notes do not hold, and allows one they do", () => {
    expect(kinds({ description: "A handmade bag." }, "red bag")).toContain("claimNotInNotes");
    expect(kinds({ description: "A handmade bag." }, "red handmade bag")).not.toContain("claimNotInNotes");
  });

  it("flags a material the notes do not hold", () => {
    expect(kinds({ keyFeatures: ["Made of silk"] }, "red scarf")).toContain("materialNotInNotes");
    expect(kinds({ keyFeatures: ["Made of silk"] }, "silk scarf")).not.toContain("materialNotInNotes");
  });

  it("flags a size or measure the notes do not hold", () => {
    expect(kinds({ description: "Available in XL." }, "kurta")).toContain("sizeNotInNotes");
    expect(kinds({ description: "It is 30 cm wide." }, "30cm wide bag")).not.toContain("sizeNotInNotes");
    expect(kinds({ description: "It is 30 cm wide." }, "wide bag")).toContain("sizeNotInNotes");
  });

  it("flags a sentence over twenty words and allows exactly twenty", () => {
    const twenty = Array.from({ length: 20 }, () => "word").join(" ") + ".";
    expect(kinds({ description: twenty }, "")).not.toContain("longSentence");
    expect(kinds({ description: twenty.replace(".", " more.") }, "")).toContain("longSentence");
  });
});

const product = (id: string, notes: EvalProduct["notes"]): EvalProduct => ({ id, photos: ["a.jpg"], notes });

describe("planRuns", () => {
  it("is every product by language by run, in a fixed order, skipping a language the product has no notes in", () => {
    const plan = planRuns([product("p1", { en: "a", hi: "b" }), product("p2", { en: "c" })], 3);
    expect(plan.map((i) => `${i.product.id}/${i.language}/${i.run}`)).toEqual([
      "p1/en/1", "p1/en/2", "p1/en/3", "p1/hi/1", "p1/hi/2", "p1/hi/3", "p2/en/1", "p2/en/2", "p2/en/3",
    ]);
  });

  it("keeps empty notes: a product with no notes is a real case", () => {
    expect(planRuns([product("p1", { en: "" })], 1)).toHaveLength(1);
  });

  it("covers the five languages the spec names", () => {
    expect(EVAL_LANGUAGES).toEqual(["en", "hi", "gu", "ur", "hinglish"]);
  });
});

describe("runEval", () => {
  const usage = { inputTokens: 1000, outputTokens: 200, thinkingTokens: 0 };

  it("calls the model once per planned run, one at a time, and records the flags", async () => {
    let live = 0;
    let most = 0;
    const call = vi.fn(async () => {
      live += 1;
      most = Math.max(most, live);
      await Promise.resolve();
      live -= 1;
      return { suggestion: { description: "A handmade bag." }, dropped: [], usage, microUsd: 500 };
    });
    const outcomes = await runEval(planRuns([product("p1", { en: "bag" })], 2), call);
    expect(call).toHaveBeenCalledTimes(2);
    expect(most).toBe(1);
    expect(outcomes[0]!.flags.map((f) => f.kind)).toContain("claimNotInNotes");
  });

  it("records a failed call as a row and carries on", async () => {
    const call = vi.fn().mockRejectedValueOnce(new Error("UNAVAILABLE: x")).mockResolvedValue({ suggestion: { name: "Bag" }, dropped: [], usage, microUsd: 1 });
    const outcomes = await runEval(planRuns([product("p1", { en: "bag" })], 2), call);
    expect(outcomes.map((o) => o.error)).toEqual(["UNAVAILABLE: x", null]);
  });
});

describe("the reviewed gaps", () => {
  const usage = { inputTokens: 1, outputTokens: 1, thinkingTokens: 0 };
  it("flags key features the save's limits dropped, since an over-five list never reaches the report", async () => {
    const call = async () => ({ suggestion: { name: "Bag" }, dropped: ["keyFeatures"], usage, microUsd: 1 });
    const [outcome] = await runEval(planRuns([product("p1", { en: "bag" })], 1), call);
    expect(outcome!.flags.map((f) => f.kind)).toContain("keyFeaturesDropped");
  });
  it("splits Hindi sentences at their own full stop, ignores plain-prose units and treats wooden as wood", () => {
    const long = Array.from({ length: 21 }, () => "\u0936\u092c\u094d\u0926").join(" ");
    expect(kinds({ description: `\u091b\u094b\u091f\u093e \u0935\u093e\u0915\u094d\u092f\u0964 ${long}\u0964` }, "")).toContain("longSentence");
    expect(kinds({ description: "It is 2 in 1 and 5 m away." }, "")).not.toContain("sizeNotInNotes");
    expect(kinds({ keyFeatures: ["Wood base"] }, "wooden base")).not.toContain("materialNotInNotes");
  });
});

describe("renderReport", () => {
  it("states the run count, the cost and every suggestion with its flags", async () => {
    const call = async () => ({ suggestion: { name: "Silk bag", description: "A bag.", keyFeatures: ["Silk"], categoryId: "c1" }, dropped: [], usage: { inputTokens: 1, outputTokens: 1, thinkingTokens: 0 }, microUsd: 2_500_000 });
    const outcomes = await runEval(planRuns([product("p9", { en: "red bag" })], 1), call);
    const report = renderReport(outcomes, { when: new Date("2026-12-19T00:00:00Z"), paisePerUsd: 8500 });
    expect(report).toContain("Runs: 1 (0 failed), 1 with at least one flag");
    expect(report).toContain("$2.5000 (₹212.50 at 8500 paise to the dollar)");
    expect(report).toContain("## p9 · en · run 1");
    expect(report).toContain("materialNotInNotes (silk)");
  });
});
