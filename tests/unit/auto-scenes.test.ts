import { beforeEach, describe, expect, it, vi } from "vitest";

const sellBases = vi.fn();
const batchSummaries = vi.fn();
const request = vi.fn();
vi.mock("@server/catalog/product.service", () => ({ productService: { sellBases, batchSummaries } }));
vi.mock("@server/content/styled.service", () => ({ styledService: { request } }));

const { autoScenesService, briefsFor, briefWith } = await import("@server/content/auto-scenes.service");
const { DomainError } = await import("@server/shared/domain-error");

const run = (id: string) => ({ enhancement: { id, state: "REQUESTED" }, usage: {} });

describe("auto pictures go through Improve with AI (auto-listing step 3)", () => {
  beforeEach(() => {
    sellBases.mockReset();
    request.mockReset();
    batchSummaries.mockReset();
    batchSummaries.mockResolvedValue(new Map());
  });

  it("asks for two square, faceless Improve with AI pictures of the cover, from the type's two briefs", async () => {
    sellBases.mockResolvedValue(new Map([["p-1", { photoRefs: ["https://cdn/cover.jpg", "https://cdn/back.jpg"], productType: "bag" }]]));
    request.mockResolvedValueOnce(run("e1")).mockResolvedValueOnce(run("e2"));
    const { runs } = await autoScenesService.start("org-1", "u-1", "p-1");
    expect(runs.map((r) => r.id)).toEqual(["e1", "e2"]);
    const [first, second] = briefsFor("bag");
    expect(request).toHaveBeenNthCalledWith(1, "org-1", "u-1", { sourceRef: "https://cdn/cover.jpg", brief: first, referenceRefs: [], face: "product-only", aspect: "1:1" });
    expect(request.mock.calls[1]?.[2]).toMatchObject({ brief: second });
  });

  it("tells the picture model what the reading found, so it draws this product and not a guess", async () => {
    sellBases.mockResolvedValue(new Map([["p-1", { photoRefs: ["https://cdn/cover.jpg"], productType: "islamic-wear" }]]));
    batchSummaries.mockResolvedValue(new Map([["p-1", { name: "Pink rida with white lace", keyFeatures: ["Matching scarf", "Layered hem"] }]]));
    request.mockResolvedValue(run("e1"));
    await autoScenesService.start("org-1", null, "p-1");
    const brief = request.mock.calls[0]?.[2].brief as string;
    expect(brief).toContain("Pink rida with white lace");
    expect(brief).toContain("Matching scarf");
    expect(brief.length).toBeLessThanOrEqual(300);
  });

  it("a long reading is trimmed feature by feature and never pushes the brief past its limit", () => {
    const long = briefWith("On a café table, morning light", { name: "Bag", keyFeatures: Array.from({ length: 30 }, (_, i) => `feature number ${i}`) });
    expect(long.length).toBeLessThanOrEqual(300);
    expect(long.startsWith("On a café table, morning light. The product is: Bag.")).toBe(true);
    expect(briefWith("Setting", { name: null, keyFeatures: ["x"] })).toBe("Setting");
  });

  it("a refusal (no credit, plan, allowance or cap) stops quietly with what was made", async () => {
    sellBases.mockResolvedValue(new Map([["p-1", { photoRefs: ["https://cdn/cover.jpg"], productType: null }]]));
    request.mockResolvedValueOnce(run("e1")).mockRejectedValueOnce(new DomainError("Not enough credit"));
    const { runs } = await autoScenesService.start("org-1", null, "p-1");
    expect(runs.map((r) => r.id)).toEqual(["e1"]);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("no photo means no pictures and no request", async () => {
    sellBases.mockResolvedValue(new Map([["p-1", { photoRefs: [], productType: null }]]));
    expect(await autoScenesService.start("org-1", null, "p-1")).toEqual({ runs: [] });
    expect(request).not.toHaveBeenCalled();
  });
});
