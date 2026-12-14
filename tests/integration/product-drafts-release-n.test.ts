/**
 * Release N of listing-drafts (D2, D3): the database knows a product may be a draft and makes none.
 * Every existing creator still makes products on sale, older rows keep saving, and the checks and
 * triggers hold a draft to its rules whatever code writes it.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { makeDraft } from "../helpers/draft-fixture";

const PREFIX = "drafts-n-";
const PHOTO = "https://placehold.co/600x600";

describe.skipIf(!isDisposableDb)("product drafts, release N (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const ids: string[] = [];
  const suffix = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    fixtures = await ensureFixtures();
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.product.deleteMany({ where: { OR: [{ id: { in: ids } }, { name: { startsWith: PREFIX } }] } });
  });

  async function draft(overrides: Parameters<typeof makeDraft>[1] = {}) {
    const row = await makeDraft(fixtures.orgId, overrides);
    ids.push(row.id);
    return row.id;
  }

  /** A row as one from before the release may be: no weight, an empty description, no stock row. */
  async function olderProduct() {
    const s = suffix();
    const row = await prisma.product.create({
      data: {
        name: `${PREFIX}older ${s}`, slug: `${PREFIX}older-${s}`, description: "", price: 120_000,
        categoryId: fixtures.categoryId, orgId: fixtures.orgId, thumbnail: PHOTO, weight: null,
        createdAt: new Date("2026-01-01T00:00:00Z"),
      },
      select: { id: true },
    });
    ids.push(row.id);
    return row.id;
  }

  it("a product from before the release with no weight, description or stock stays on sale and saves (spec A12)", async () => {
    const { productsRepository } = await import("@server/catalog/product.read.repository");
    const { productsService } = await import("@server/catalog/admin.product.service");
    const id = await olderProduct();

    expect(await prisma.product.findUniqueOrThrow({ where: { id }, select: { putOnSaleAt: true, madeAsDraft: true } }))
      .toMatchObject({ putOnSaleAt: expect.any(Date), madeAsDraft: false });
    expect(await productsRepository.getProductById(id)).toMatchObject({ id });

    // Any writer that leaves weight and description as they are is not refused by the new checks.
    await prisma.product.update({ where: { id }, data: { name: `${PREFIX}renamed ${suffix()}` } });
    // And the form's own save asks for nothing it did not ask for before.
    await productsService.updateProduct(
      id,
      {
        name: `${PREFIX}saved ${suffix()}`, description: "", price: 1200, orgId: fixtures.orgId,
        categoryId: fixtures.categoryId, weight: 0.4, media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }],
        stockLocations: [], seenVersion: 0,
      },
      { userId: fixtures.userId, team: false },
    );
    expect(await prisma.product.findUniqueOrThrow({ where: { id }, select: { putOnSaleAt: true, version: true } }))
      .toMatchObject({ putOnSaleAt: expect.any(Date), version: 1 });
  });

  it("a complete spreadsheet row is on sale after upload (spec A13)", async () => {
    const { createProducts } = await import("@server/catalog/bulk/bulk-product.service");
    const location = await prisma.orgAddress.findUniqueOrThrow({ where: { id: fixtures.orgAddressId }, select: { name: true } });
    const name = `${PREFIX}sheet ${suffix()}`;
    await createProducts(fixtures.orgId, [{
      rowNumber: 2,
      row: {
        name, description: "d", price: 10, categorySlug: fixtures.categorySlug, weight: 1, factLabels: {},
        measurements: {}, tags: [], images: ["a.jpg"], stock: { [location.name]: 3 }, imageUrls: { "a.jpg": PHOTO },
      },
    }]);
    expect(await prisma.product.findFirstOrThrow({ where: { name }, select: { putOnSaleAt: true, madeAsDraft: true } }))
      .toMatchObject({ putOnSaleAt: expect.any(Date), madeAsDraft: false });
  });

  it("a marketplace import makes a product on sale, or on sale and archived, as today (spec A13)", async () => {
    const { productsService } = await import("@server/catalog/admin.product.service");
    const input = (name: string) => ({
      name, description: "From a marketplace", price: 99_900, orgId: fixtures.orgId, categoryId: fixtures.categoryId,
      weight: 0.5, media: [{ kind: "IMAGE" as const, ref: PHOTO, isThumbnail: true }], stockLocations: [],
    });
    const [live, archived] = await prisma.$transaction(async (tx) => [
      await productsService.createForListingIn(tx, input(`${PREFIX}import ${suffix()}`), false),
      await productsService.createForListingIn(tx, input(`${PREFIX}import-archived ${suffix()}`), true),
    ]);
    ids.push(live.id, archived.id);
    const rows = await prisma.product.findMany({ where: { id: { in: [live.id, archived.id] } }, select: { id: true, putOnSaleAt: true, archivedAt: true, madeAsDraft: true } });
    expect(rows.find((r) => r.id === live.id)).toMatchObject({ putOnSaleAt: expect.any(Date), archivedAt: null, madeAsDraft: false });
    expect(rows.find((r) => r.id === archived.id)).toMatchObject({ putOnSaleAt: expect.any(Date), archivedAt: expect.any(Date) });
  });

  describe("the three checks (D2)", () => {
    it("a draft cannot be archived", async () => {
      const id = await draft();
      await expect(prisma.product.update({ where: { id }, data: { archivedAt: new Date() } }))
        .rejects.toThrow(/Product_draft_not_archived/);
    });

    it("nothing goes on sale without a name, slug, price, category and photo", async () => {
      const id = await draft({ name: `${PREFIX}basics ${suffix()}`, price: 50_000, categoryId: fixtures.categoryId, thumbnail: PHOTO });
      await expect(prisma.product.update({ where: { id }, data: { putOnSaleAt: new Date() } }))
        .rejects.toThrow(/Product_on_sale_has_basics/);
    });

    it("a product made as a draft goes on sale only with a description and a weight", async () => {
      const s = suffix();
      const id = await draft({ name: `${PREFIX}complete ${s}`, slug: `${PREFIX}complete-${s}`, price: 50_000, categoryId: fixtures.categoryId, thumbnail: PHOTO, description: "  " });
      await expect(prisma.product.update({ where: { id }, data: { putOnSaleAt: new Date(), weight: 0.3 } }))
        .rejects.toThrow(/Product_put_on_sale_complete/);
      await expect(prisma.product.update({ where: { id }, data: { putOnSaleAt: new Date(), description: "Cotton", weight: 0 } }))
        .rejects.toThrow(/Product_put_on_sale_complete/);
      await prisma.product.update({ where: { id }, data: { putOnSaleAt: new Date(), description: "Cotton", weight: 0.3 } });
    });
  });

  it("price history starts when a draft goes on sale, and follows a price on sale or archived (D2, R7)", async () => {
    const s = suffix();
    const id = await draft({ name: `${PREFIX}history ${s}`, slug: `${PREFIX}history-${s}`, price: 10_000, categoryId: fixtures.categoryId, thumbnail: PHOTO, description: "d", weight: 0.2 });
    const history = () => prisma.productPriceHistory.findMany({ where: { productId: id }, orderBy: { id: "asc" }, select: { pricePaise: true } });

    await prisma.product.update({ where: { id }, data: { price: 11_000 } });
    await prisma.product.update({ where: { id }, data: { price: 12_000 } });
    expect(await history()).toEqual([]);

    await prisma.product.update({ where: { id }, data: { putOnSaleAt: new Date() } });
    expect(await history()).toEqual([{ pricePaise: 12_000 }]);

    await prisma.product.update({ where: { id }, data: { name: `${PREFIX}history renamed ${s}` } });
    await prisma.product.update({ where: { id }, data: { price: 13_000 } });
    await prisma.product.update({ where: { id }, data: { archivedAt: new Date() } });
    await prisma.product.update({ where: { id }, data: { price: 14_000 } });
    expect(await history()).toEqual([{ pricePaise: 12_000 }, { pricePaise: 13_000 }, { pricePaise: 14_000 }]);
  });

  it("a product made on sale records its price at once, as before (D2)", async () => {
    const id = await olderProduct();
    expect(await prisma.productPriceHistory.count({ where: { productId: id } })).toBe(1);
  });

  it("a draft whose category is cleared loses its type: no category, no type (D2)", async () => {
    const s = suffix();
    const type = `${PREFIX}type-${s}`;
    await prisma.productType.create({ data: { key: type, label: "Drafts N", facts: [], measures: [], variantAxis: [], kinds: [], factLabels: {}, labelFrom: [] } });
    const category = await prisma.category.create({ data: { name: `${PREFIX}cat ${s}`, slug: `${PREFIX}cat-${s}`, description: "x", heroImage: "/x.jpg", productType: type } });
    try {
      const id = await draft({ categoryId: category.id });
      const typeOf = async () => (await prisma.product.findUniqueOrThrow({ where: { id }, select: { productType: true } })).productType;
      expect(await typeOf()).toBe(type);
      await prisma.product.update({ where: { id }, data: { categoryId: null } });
      expect(await typeOf()).toBeNull();
      await prisma.product.delete({ where: { id } });
    } finally {
      await prisma.category.delete({ where: { id: category.id } });
      await prisma.productType.delete({ where: { key: type } });
    }
  });

  it("a storefront list read drops a row that does not narrow and returns the rest (D3)", async () => {
    const { productsRepository } = await import("@server/catalog/product.read.repository");
    const onSale = await olderProduct();
    // Reachable by today's predicate (not archived) but nameless and priceless: only the narrowing stops it.
    const nameless = await draft({ categoryId: fixtures.categoryId });
    const rows = await productsRepository.getProducts({ ids: [onSale, nameless], categoryIds: [fixtures.categoryId] });
    expect(rows.map((row) => row.id)).toEqual([onSale]);
    await expect(productsRepository.getProductById(nameless)).rejects.toMatchObject({ name: "NotFoundError" });
  });

  it("the dashboard never titles a review on a draft 'New review for null' (D3, U3)", async () => {
    const { adminDashboardRepository } = await import("@server/analytics/dashboard.repository");
    const id = await draft();
    // Review create refuses a draft, so this row is a defect; a template literal hides it from the compiler.
    await prisma.review.create({ data: { productId: id, userId: fixtures.userId, rating: 5, userName: `${PREFIX}reviewer` } });
    await expect(adminDashboardRepository.getRecentActivities(50)).rejects.toThrow(/is a draft/);
  });
});
