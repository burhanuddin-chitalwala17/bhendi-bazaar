/**
 * Listing-drafts U11 on the database: the Drafts shelf is newest change first, Home's shelf counts and the stats split
 * on sale from drafts (R8, A16), and the setup step reads only a product on sale (R18).
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { makeDraft } from "../helpers/draft-fixture";

const PREFIX = "drafts-shelf-";

describe.skipIf(!isDisposableDb)("the Drafts shelf and Home's counts (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const s = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  let orgId: string;
  let older: string;
  let newer: string;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    fixtures = await ensureFixtures();
    // A shop of its own, so the counts are exact whatever else the database holds.
    orgId = (await prisma.org.create({ data: { name: `${PREFIX}${s}`, code: `DS${s.slice(0, 6).toUpperCase()}`, handle: `${PREFIX}${s}`, email: `${PREFIX}${s}@example.invalid`, profile: { create: {} } }, select: { id: true } })).id;
    // Made in the other order from how they were last changed, so creation order cannot pass for change order.
    newer = (await makeDraft(orgId, { lastEditedAt: new Date("2026-12-18T10:00:00Z") })).id;
    older = (await makeDraft(orgId, { name: `${PREFIX}older ${s}`, lastEditedAt: new Date("2026-12-01T10:00:00Z") })).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.product.deleteMany({ where: { orgId } });
    await prisma.org.deleteMany({ where: { id: orgId } });
  });

  it("R8: the Drafts shelf lists the draft changed last first, an unnamed one included", async () => {
    const { productLookupRepository } = await import("@server/catalog/product-lookup.repository");
    const { products } = await productLookupRepository.getProducts({ orgId, shelf: "drafts", limit: 50 });
    expect(products.map((p) => p.id)).toEqual([newer, older]);
  });

  it("R8, A16: shelf counts and stats split drafts from what is on sale, and name the newest draft", async () => {
    const { productLookupRepository } = await import("@server/catalog/product-lookup.repository");
    expect(await productLookupRepository.shelfCounts(orgId)).toEqual({ onSale: 0, drafts: 2, newestDraftId: newer });
    const stats = await productLookupRepository.getStats(orgId);
    expect(stats).toMatchObject({ totalProducts: 0, draftProducts: 2, archivedProducts: 0 });
  });

  it("R18: with only drafts the setup list's product step is open; one product on sale ticks it", async () => {
    const { orgOnboardingService } = await import("@server/catalog/org-onboarding.service");
    const step = async () => (await orgOnboardingService.status(orgId)).steps.find((x) => x.key === "product")?.done;
    expect(await step()).toBe(false);
    await prisma.product.create({
      data: {
        name: `${PREFIX}live ${s}`, slug: `${PREFIX}live-${s}`, description: "Live", price: 90_000, categoryId: fixtures.categoryId, orgId,
        thumbnail: "https://placehold.co/600x600",
      },
    });
    expect(await step()).toBe(true);
    const { productLookupRepository } = await import("@server/catalog/product-lookup.repository");
    expect(await productLookupRepository.shelfCounts(orgId)).toMatchObject({ onSale: 1, drafts: 2 });
  });
});
