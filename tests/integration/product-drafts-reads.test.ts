/**
 * Release N of listing-drafts (D4): one predicate in three forms, and every reader classified by it.
 * A draft complete enough to pass for a product on sale is still found by no buyer's read, counted
 * by no buyer's or platform's figure, and listed only on the seller's Drafts shelf.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { makeDraft } from "../helpers/draft-fixture";

const PREFIX = "drafts-reads-";
const PHOTO = "https://placehold.co/600x600";

describe.skipIf(!isDisposableDb)("product drafts, the reads (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const s = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  let familyId: string;
  let onSaleId: string;
  let draftId: string;
  const draftName = `${PREFIX}draft ${s}`;
  const draftSlug = `${PREFIX}draft-${s}`;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    fixtures = await ensureFixtures();
    familyId = (await prisma.productFamily.create({ data: { orgId: fixtures.orgId, name: `${PREFIX}family ${s}` }, select: { id: true } })).id;
    onSaleId = (await prisma.product.create({
      data: {
        name: `${PREFIX}on sale ${s}`, slug: `${PREFIX}on-sale-${s}`, description: "On sale", price: 90_000,
        categoryId: fixtures.categoryId, orgId: fixtures.orgId, thumbnail: PHOTO, familyId,
      },
      select: { id: true },
    })).id;
    // Everything a product on sale has, save being put on sale: only the predicate can tell them apart.
    draftId = (await makeDraft(fixtures.orgId, {
      name: draftName, slug: draftSlug, description: "Nearly", price: 80_000, weight: 0.5,
      categoryId: fixtures.categoryId, thumbnail: PHOTO, familyId, flags: ["HERO", "FEATURED"],
    })).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.product.deleteMany({ where: { name: { startsWith: PREFIX } } });
    if (familyId) await prisma.productFamily.deleteMany({ where: { id: familyId } });
  });

  it("a draft is not found in search, its category, the shop's store, by its address, in a feed or among a sibling's colours (spec A2)", async () => {
    const { productsRepository } = await import("@server/catalog/product.read.repository");

    expect((await productsRepository.searchProducts(draftName, 20)).map((p) => p.id)).not.toContain(draftId);
    const inCategory = await productsRepository.getProducts({ categoryIds: [fixtures.categoryId], search: PREFIX, limit: 50 });
    expect(inCategory.map((p) => p.id)).toEqual([onSaleId]);
    const inStore = await productsRepository.getProducts({ orgId: fixtures.orgId, search: PREFIX, limit: 50 });
    expect(inStore.map((p) => p.id)).toEqual([onSaleId]);
    expect(await productsRepository.countProducts({ orgId: fixtures.orgId, search: PREFIX })).toBe(1);
    expect(await productsRepository.getProductBySlug(draftSlug)).toBeNull();
    expect(await productsRepository.orgIdForSlug(draftSlug)).toBeNull();
    expect(await productsRepository.getProductById(draftId)).toBeNull();
    expect((await productsRepository.listForChannelFeed([fixtures.orgId])).map((p) => p.id)).not.toContain(draftId);
    expect((await productsRepository.listSlugs()).map((p) => p.slug)).not.toContain(draftSlug);
    expect((await productsRepository.getFamilySiblings(familyId)).map((p) => p.id)).toEqual([onSaleId]);
    expect((await productsRepository.getHeroProducts(100)).map((p) => p.id)).not.toContain(draftId);
    expect(await productsRepository.isAvailable(draftId)).toBe(false);
    expect(await productsRepository.isOnSale(draftId)).toBe(false);
    expect((await productsRepository.listForPicker({ orgId: fixtures.orgId, search: PREFIX })).products.map((p) => p.id)).toEqual([onSaleId]);
  });

  it("the shop's, the buyers' and the platform's counts never include a draft (spec R8)", async () => {
    const { productsRepository } = await import("@server/catalog/product.read.repository");
    const { productLookupRepository } = await import("@server/catalog/product-lookup.repository");
    const { productFamilyRepository } = await import("@server/listing/product-family.repository");
    const { orgRepository } = await import("@server/catalog/org.repository");

    const before = {
      store: await productsRepository.countOnSaleForOrg(fixtures.orgId),
      stats: await productLookupRepository.getStats(fixtures.orgId),
      sellable: (await productFamilyRepository.counts(fixtures.orgId)).sellable,
      platform: (await orgRepository.findById(fixtures.orgId))?.productCount,
    };
    const another = await makeDraft(fixtures.orgId, { name: `${PREFIX}another ${s}`, price: 100 });

    expect(await productsRepository.countOnSaleForOrg(fixtures.orgId)).toBe(before.store);
    const stats = await productLookupRepository.getStats(fixtures.orgId);
    expect(stats.totalProducts).toBe(before.stats.totalProducts);
    expect(stats.archivedProducts).toBe(before.stats.archivedProducts);
    expect(stats.totalInventoryValue).toBe(before.stats.totalInventoryValue);
    expect((await productFamilyRepository.counts(fixtures.orgId)).sellable).toBe(before.sellable);
    expect((await orgRepository.findById(fixtures.orgId))?.productCount).toBe(before.platform);
    await prisma.product.delete({ where: { id: another.id } });
  });

  it("the seller's shelves: on sale by default, drafts apart, and all never a draft (D4)", async () => {
    const { productLookupRepository } = await import("@server/catalog/product-lookup.repository");
    const ids = async (shelf?: "on_sale" | "drafts" | "archived" | "all") =>
      (await productLookupRepository.getProducts({ orgId: fixtures.orgId, search: PREFIX, shelf, limit: 50 })).products.map((p) => p.id);

    expect(await ids()).toEqual([onSaleId]);
    expect(await ids("on_sale")).toEqual([onSaleId]);
    expect(await ids("drafts")).toEqual([draftId]);
    expect(await ids("archived")).toEqual([]);
    expect(await ids("all")).toEqual([onSaleId]);
  });

  it("the console still answers N−1's shelf=available, as on sale (H7)", async () => {
    const { productListScopeSchema } = await import("@/lib/validation/schemas/product-list.schema");
    const { shelfFromQuery } = await import("@server/catalog/product.visibility");
    const { productLookupRepository } = await import("@server/catalog/product-lookup.repository");

    const scope = productListScopeSchema.parse({ shelf: "available", search: PREFIX });
    const fromBody = await productLookupRepository.getProducts({ orgId: fixtures.orgId, ...scope, limit: 50 });
    const fromUrl = await productLookupRepository.getProducts({ orgId: fixtures.orgId, search: PREFIX, shelf: shelfFromQuery("available"), limit: 50 });
    expect(fromBody.products.map((p) => p.id)).toEqual([onSaleId]);
    expect(fromUrl.products.map((p) => p.id)).toEqual([onSaleId]);
  });
});
