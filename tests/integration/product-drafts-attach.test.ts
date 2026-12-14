// Release N of listing-drafts (D6–D7): a draft joins no other aggregate — no offer, no auction, no
// marketplace link — a sheet row with its SKU fills it and leaves it a draft, and archive skips it.
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { makeDraft } from "../helpers/draft-fixture";

vi.mock("next-auth", () => ({ getServerSession: async () => null }));
vi.mock("@/lib/auth-config", () => ({ authOptions: {} }));

const PREFIX = "drafts-attach-";
const PHOTO = "https://placehold.co/600x600";

describe.skipIf(!isDisposableDb)("product drafts, the attach refusals (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const s = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const draftSku = `${PREFIX}SKU-${s}`.toUpperCase();
  const draftName = `${PREFIX}draft ${s}`;
  let onSaleId: string;
  let draftId: string;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    fixtures = await ensureFixtures();
    const base = { description: "Fixture", price: 70_000, weight: 0.5, categoryId: fixtures.categoryId, thumbnail: PHOTO };
    const stocked = { stockLocations: { create: { orgAddressId: fixtures.orgAddressId, quantity: 20 } } };
    onSaleId = (await prisma.product.create({
      data: { ...base, name: `${PREFIX}on sale ${s}`, slug: `${PREFIX}on-sale-${s}`, orgId: fixtures.orgId, ...stocked },
      select: { id: true },
    })).id;
    // Everything a product on sale has, a SKU and stock included, save being put on sale.
    draftId = (await makeDraft(fixtures.orgId, { ...base, name: draftName, sku: draftSku, ...stocked })).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    // By prefix, so an offer a mutated run left on a draft is cleared too.
    const offers = { OR: [{ label: { startsWith: PREFIX } }, { label: { startsWith: `Markdown — ${PREFIX}` } }] };
    await prisma.promotionTarget.deleteMany({ where: { OR: [{ promotion: offers }, { product: { name: { startsWith: PREFIX } } }] } });
    await prisma.promotion.deleteMany({ where: offers });
    await prisma.biddingEvent.deleteMany({ where: { product: { name: { startsWith: PREFIX } } } });
    await prisma.productMedia.deleteMany({ where: { product: { name: { startsWith: PREFIX } } } });
    await prisma.productStock.deleteMany({ where: { product: { name: { startsWith: PREFIX } } } });
    await prisma.product.deleteMany({ where: { name: { startsWith: PREFIX } } });
  });

  const offer = (productIds: string[]) => ({
    label: `${PREFIX}offer ${Math.random().toString(36).slice(2, 7)}`, trigger: "AUTOMATIC" as const, valueType: "PERCENT" as const,
    percent: 10, startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 3_600_000), isActive: true,
    categoryIds: [], productIds,
  });

  it("an offer cannot target a draft, by the shop or the platform, and the picker never names one (spec A2, D6)", async () => {
    const { adminPromotionService } = await import("@server/promotions/admin.promotion.service");
    const { productsRepository } = await import("@server/catalog/product.read.repository");

    await expect(adminPromotionService.create(offer([onSaleId, draftId]), { scope: "ORG", orgId: fixtures.orgId }))
      .rejects.toMatchObject({ message: `${draftName} is still a draft. Put it on sale first.`, field: "productIds" });
    await expect(adminPromotionService.create(offer([draftId]), { scope: "PLATFORM", userId: fixtures.userId }))
      .rejects.toThrow("is still a draft");
    expect(await prisma.promotionTarget.count({ where: { productId: draftId } })).toBe(0);

    // An archived product may still be a target, as today: only a draft is refused (Q30).
    const archivedId = (await prisma.product.create({
      data: { name: `${PREFIX}archived ${s}`, slug: `${PREFIX}archived-${s}`, description: "d", price: 1_000, categoryId: fixtures.categoryId, orgId: fixtures.orgId, thumbnail: PHOTO, archivedAt: new Date() },
      select: { id: true },
    })).id;
    await adminPromotionService.create(offer([onSaleId, archivedId]), { scope: "ORG", orgId: fixtures.orgId });
    expect((await productsRepository.listByIds([onSaleId, draftId])).map((p) => p.id)).toEqual([onSaleId]);
  });

  it("a sale price is no markdown on a draft (D6)", async () => {
    const { promotionService } = await import("@server/promotions/promotion.service");
    await expect(promotionService.setProductMarkdown({ productId: draftId, productName: draftName, orgId: fixtures.orgId, fixedPricePaise: 50_000 }))
      .rejects.toThrow("is still a draft");
    expect(await prisma.promotion.count({ where: { id: `mkdn_${draftId}` } })).toBe(0);
  });

  it("an auction cannot be opened on a draft (spec A2, D6)", async () => {
    const { biddingService } = await import("@server/bidding/bidding.service");
    await expect(biddingService.productFacts(fixtures.orgId, draftId)).rejects.toThrow("Product not found");
    const { products } = await biddingService.pickableProducts(fixtures.orgId, PREFIX);
    expect(products.map((p) => p.id)).not.toContain(draftId);

    // The write's own refusal, behind the stock lock: as if the pre-check had passed and lost a race.
    const facts = vi.spyOn(biddingService, "productFacts").mockResolvedValue({ id: draftId, name: draftName, pricePaise: 70_000, unitsOnHand: 20 });
    try {
      await expect(biddingService.create({
        productId: draftId, startAt: new Date(Date.now() + 60_000), endAt: new Date(Date.now() + 3_600_000),
        startingBid: 100, maxIncrease: 500, quickBids: [50, 100],
      } as Parameters<typeof biddingService.create>[0], fixtures.orgId, fixtures.userId)).rejects.toThrow("That item is no longer available.");
    } finally {
      facts.mockRestore();
    }
    expect(await prisma.biddingEvent.count({ where: { productId: draftId } })).toBe(0);
  });

  it("a marketplace listing with a draft's SKU does not link to it, and a new product cannot take that SKU (spec A2, D6)", async () => {
    const { productService } = await import("@server/catalog/product.service");
    const { channelSettleService } = await import("@server/channels/channel-settle.service");

    expect((await productService.listWithSku(fixtures.orgId)).map((p) => p.id)).not.toContain(draftId);
    expect((await productService.listForMatching(fixtures.orgId)).map((p) => p.id)).not.toContain(draftId);
    expect(await productService.settleFacts(fixtures.orgId, draftId)).toBeNull();
    expect(await productService.compareFacts(fixtures.orgId, draftId)).toBeNull();
    expect(await productService.forListing(fixtures.orgId, [draftId])).toEqual([]);
    // Not linkable, yet still the SKU's holder: the settle names it rather than meeting the unique index.
    await expect(channelSettleService.assertSkuFree(fixtures.orgId, draftSku.toLowerCase()))
      .rejects.toThrow(`SKU ${draftSku} is already used by ${draftName}.`);
  });

  it("archive refuses a draft, and a selection with a draft archives the rest (D7)", async () => {
    const { productsService } = await import("@server/catalog/admin.product.service");
    const { productBulkService } = await import("@server/catalog/product-bulk.service");
    const { BULK_ACTOR, BULK_SKIP_REASON } = await import("@server/catalog/product-bulk.types");

    await expect(productsService.archiveProduct(draftId, { orgId: fixtures.orgId, userId: fixtures.userId }))
      .rejects.toThrow("A draft is removed, not archived.");

    const other = (await prisma.product.create({
      data: { name: `${PREFIX}to archive ${s}`, slug: `${PREFIX}to-archive-${s}`, description: "d", price: 1_000, categoryId: fixtures.categoryId, orgId: fixtures.orgId, thumbnail: PHOTO },
      select: { id: true },
    })).id;
    const result = await productBulkService.archive({ kind: BULK_ACTOR.ORG, orgId: fixtures.orgId, userId: fixtures.userId }, [other, draftId]);
    expect(result.updated).toBe(1);
    expect(result.skipped).toEqual([{ productId: draftId, reason: BULK_SKIP_REASON.NOT_FOUND }]);
    expect(await prisma.product.findUniqueOrThrow({ where: { id: draftId }, select: { archivedAt: true, putOnSaleAt: true } }))
      .toEqual({ archivedAt: null, putOnSaleAt: null });
  });

  it("a sheet row with a draft's SKU fills the draft and leaves it a draft; a sale price on it is that row's error (spec A13, D6)", async () => {
    const { createProducts, validateCreateRows } = await import("@server/catalog/bulk/bulk-product.service");
    const location = await prisma.orgAddress.findUniqueOrThrow({ where: { id: fixtures.orgAddressId }, select: { name: true } });
    const row = (extra: { salePrice?: number } = {}) => ({
      name: `${PREFIX}draft from sheet ${s}`, description: "From the sheet", price: 900, categorySlug: fixtures.categorySlug, sku: draftSku,
      weight: 1.5, factLabels: {}, measurements: {}, tags: [], images: ["a.jpg"], stock: { [location.name]: 4 }, imageUrls: { "a.jpg": PHOTO },
      ...extra,
    });

    expect(await validateCreateRows(fixtures.orgId, [{ rowNumber: 2, row: row({ salePrice: 800 }) }])).toEqual([
      { row: 2, field: "salePrice", message: `SKU ${draftSku} is a draft. Leave its sale price empty until it is on sale.` },
    ]);
    expect(await validateCreateRows(fixtures.orgId, [{ rowNumber: 2, row: row() }])).toEqual([]);

    // Create re-checks what validation said, as the ceiling is re-checked: nothing is written.
    await expect(createProducts(fixtures.orgId, [{ rowNumber: 2, row: row({ salePrice: 800 }) }])).rejects.toThrow("is a draft");
    expect(await prisma.product.findUniqueOrThrow({ where: { id: draftId }, select: { name: true } })).toEqual({ name: draftName });

    const result = await createProducts(fixtures.orgId, [{ rowNumber: 2, row: row() }]);
    expect(result).toMatchObject({ created: 0, updated: 1, productIds: [draftId] });
    expect(await prisma.product.findUniqueOrThrow({ where: { id: draftId }, select: { name: true, price: true, putOnSaleAt: true } }))
      .toEqual({ name: `${PREFIX}draft from sheet ${s}`, price: 90_000, putOnSaleAt: null });
  });
});
