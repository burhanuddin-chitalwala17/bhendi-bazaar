/** listing-drafts U9 (D14): a measure that cannot be written is logged, never a lost save. */
import { describe, expect, it, vi } from "vitest";

vi.mock("@server/listing/product-measure.repository", () => ({
  productMeasureRepository: {
    saved: vi.fn().mockRejectedValue(new Error("db down")),
    removed: vi.fn().mockRejectedValue(new Error("db down")),
    putOnSale: vi.fn().mockRejectedValue(new Error("db down")),
    madeOnSale: vi.fn().mockRejectedValue(new Error("db down")),
    madeAs: vi.fn(),
  },
}));
vi.mock("@server/catalog/product.service", () => ({ productService: { marketplaceFacts: vi.fn().mockResolvedValue(null) } }));
vi.mock("@server/listing/product-type.repository", () => ({ productTypeRepository: { byKey: vi.fn().mockResolvedValue(null) } }));

import { productMeasureService } from "@server/listing/product-measure.service";

describe("productMeasureService never fails the command it follows (spec R12)", () => {
  it("logs and resolves when the write fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(productMeasureService.draftSaved({ productId: "p", orgId: "o", madeAs: "FORM" })).resolves.toBeUndefined();
    await expect(productMeasureService.draftRemoved("p", "o")).resolves.toBeUndefined();
    await expect(productMeasureService.putOnSale("p", "o")).resolves.toBeUndefined();
    await expect(productMeasureService.madeOnSale("o", "SPREADSHEET", [{ productId: "p", putOnSaleAt: new Date() }])).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(4);
    log.mockRestore();
  });
});
