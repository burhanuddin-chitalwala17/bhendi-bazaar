/** The words a draft's refusals carry (listing-drafts ux.md copy deck, spec R15, R16, A15). */
import { describe, expect, it, vi } from "vitest";
import { versionConflictMessage } from "@server/catalog/product-edit";
import { ApiError } from "@/lib/api-error";
import { ProductsApiClient } from "@/components/product/console/productsApiClient";

const now = new Date("2026-12-18T10:00:00Z");
const edit = { lastEditedById: "u2", lastEditedAt: new Date("2026-12-18T09:58:00Z"), teamEditedAt: null, lastEditedByName: "Aamir" };

describe("the conflict's words (spec A15, R16)", () => {
  it("a draft says what its form does: the newest copy, the seller's changes put back and marked (A15)", () => {
    expect(versionConflictMessage(edit, "u1", now, true)).toBe(
      "Aamir changed this product 2 min ago. You're seeing the newest copy, with your own changes put back and marked. Check them, then carry on.",
    );
  });

  it("a product on sale keeps today's words (A8)", () => {
    expect(versionConflictMessage(edit, "u1", now)).toBe("Aamir changed this product 2 min ago. We loaded the latest and kept your changes — check and save.");
  });
});

describe("Put on sale's 422 is a result, not a failure (ux S3)", () => {
  const client = new ProductsApiClient("org-1");
  const reply = (status: number, body: unknown) =>
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })));

  it("comes back as a value naming what is missing (A3)", async () => {
    reply(422, { status: "missing", missing: ["weight"] });
    await expect(client.putOnSale("d-1", { seenVersion: 1 })).resolves.toEqual({ status: "missing", missing: ["weight"] });
  });

  it("every other refusal stays an ApiError (A15)", async () => {
    reply(409, { error: "Aamir changed this product just now.", details: [{ path: "seenVersion", message: "x" }] });
    await expect(client.putOnSale("d-1", { seenVersion: 1 })).rejects.toBeInstanceOf(ApiError);
    reply(422, { error: "Something else" });
    await expect(client.putOnSale("d-1", { seenVersion: 1 })).rejects.toBeInstanceOf(ApiError);
  });
});
