/**
 * listing-drafts U9 (D14): the measure row follows a product from its first draft: seconds added, qualified once,
 * the question share at Put on sale, removal kept, and the other roads in leaving their mark.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const PREFIX = "measure-";
const PHOTO = "https://placehold.co/600x600";

describe.skipIf(!isDisposableDb)("product measure (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let service: typeof import("@server/catalog/admin.product.service").productsService;
  let team: typeof import("@server/catalog/product-team.service").productTeamService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const ids: string[] = [];
  const suffix = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const me = () => ({ userId: fixtures.userId, team: false });
  const measure = (productId: string) => prisma.productMeasure.findUniqueOrThrow({ where: { productId } });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ productsService: service } = await import("@server/catalog/admin.product.service"));
    ({ productTeamService: team } = await import("@server/catalog/product-team.service"));
    fixtures = await ensureFixtures();
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.productMeasure.deleteMany({ where: { productId: { in: ids } } });
    await prisma.adminLog.deleteMany({ where: { resourceId: { in: ids } } });
    await prisma.product.deleteMany({ where: { OR: [{ id: { in: ids } }, { name: { startsWith: PREFIX } }] } });
  });

  async function draft(fields: Record<string, unknown> = {}, editor = me()) {
    const made = await service.createDraft(fixtures.orgId, { name: `${PREFIX}${suffix()}`, ...fields } as never, editor);
    ids.push(made.id);
    return made;
  }

  it("a draft's seconds add up across saves, it is qualified once, and Put on sale records 'form' and the time (spec A11)", async () => {
    const made = await draft({ activeSeconds: 100 });
    const first = await measure(made.id);
    expect(first).toMatchObject({ madeAs: "FORM", activeSeconds: 100, qualifiedAt: null, putOnSaleAt: null, removedAt: null, orgId: fixtures.orgId });

    // A photograph and one more field: qualified.
    const second = await service.saveDraft(made.id, fixtures.orgId, { seenVersion: made.version, media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }], activeSeconds: 140 }, me());
    const qualified = await measure(made.id);
    expect(qualified.activeSeconds).toBe(240); // four minutes
    expect(qualified.qualifiedAt).not.toBeNull();

    const third = await service.saveDraft(made.id, fixtures.orgId, { seenVersion: second.version, description: "Cotton", price: 899, categoryId: fixtures.categoryId, weight: 0.4, stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }], activeSeconds: 0 }, me());
    expect((await measure(made.id)).qualifiedAt).toEqual(qualified.qualifiedAt); // set once

    expect((await service.putOnSale(made.id, fixtures.orgId, { seenVersion: third.version }, me())).status).toBe("onSale");
    const done = await measure(made.id);
    expect(done).toMatchObject({ madeAs: "FORM", activeSeconds: 240 });
    expect(done.putOnSaleAt).not.toBeNull();
    expect(done.startedAt.getTime()).toBeLessThanOrEqual(done.putOnSaleAt!.getTime());
  });

  it("a draft removed after qualifying keeps its record with the moment it went (spec A7, A11, Q3)", async () => {
    const made = await draft({ media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }] });
    expect((await measure(made.id)).qualifiedAt).not.toBeNull();
    expect(await service.removeDraft(made.id, fixtures.orgId)).toEqual({ removed: true });
    expect(await prisma.product.count({ where: { id: made.id } })).toBe(0);
    const kept = await measure(made.id);
    expect(kept.removedAt).not.toBeNull();
    expect(kept.qualifiedAt).not.toBeNull();
  });

  it("copies and the team's drafts say so, and a copy's answers are told from the shop's own (spec R12)", async () => {
    const source = await draft({ description: "Cotton", price: 500, categoryId: fixtures.categoryId, weight: 0.4, media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }], stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 1 }], facts: { colour: "black" } });
    const put = await service.putOnSale(source.id, fixtures.orgId, { seenVersion: source.version }, me());
    expect(put.status).toBe("onSale");
    const copy = await draft({ copyFrom: source.id, name: `${PREFIX}copy ${suffix()}` });
    expect(await measure(copy.id)).toMatchObject({ madeAs: "COPY", answeredByCopy: 1 });
    const teamMade = await team.createDraft(fixtures.orgId, { name: `${PREFIX}team ${suffix()}`, reason: "Asked by phone" } as never, fixtures.userId);
    ids.push(teamMade.id);
    expect(await team.removeDraft(teamMade.id)).toEqual({ removed: true });
    expect((await measure(teamMade.id)).madeAs).toBe("TEAM");
  });

  it("a copy's answers are taken off the shop's count at Put on sale (spec A11, M3)", async () => {
    const { productMeasureRepository: repo } = await import("@server/listing/product-measure.repository");
    const id = `${PREFIX}share-${suffix()}`;
    ids.push(id);
    await repo.saved({ productId: id, orgId: fixtures.orgId, madeAs: "COPY", answeredByCopy: 2 }, new Date());
    await repo.putOnSale(id, fixtures.orgId, { questionsAsked: 5, answeredByProduct: 3 }, new Date());
    expect(await measure(id)).toMatchObject({ questionsAsked: 5, answeredByShop: 1, answeredByCopy: 2 });
    // More copied than answered (the shop cleared one) never goes below zero.
    const other = `${PREFIX}share-${suffix()}`;
    ids.push(other);
    await repo.saved({ productId: other, orgId: fixtures.orgId, madeAs: "COPY", answeredByCopy: 4 }, new Date());
    await repo.putOnSale(other, fixtures.orgId, { questionsAsked: 5, answeredByProduct: 1 }, new Date());
    expect((await measure(other)).answeredByShop).toBe(0);
  });

  it("a record that exists is kept when the same product is made on sale again (spec R12)", async () => {
    const { productMeasureRepository: repo } = await import("@server/listing/product-measure.repository");
    const id = `${PREFIX}dup-${suffix()}`;
    ids.push(id);
    await repo.saved({ productId: id, orgId: fixtures.orgId, madeAs: "FORM", activeSeconds: 30 }, new Date());
    await repo.madeOnSale(fixtures.orgId, "SPREADSHEET", [{ productId: id, putOnSaleAt: new Date() }]);
    expect(await measure(id)).toMatchObject({ madeAs: "FORM", activeSeconds: 30, putOnSaleAt: null });
  });

  it("a replayed Put on sale does not move what already happened (spec R12)", async () => {
    const { productMeasureRepository } = await import("@server/listing/product-measure.repository");
    const made = await draft({ description: "Cotton", price: 500, categoryId: fixtures.categoryId, weight: 0.4, media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }], stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 1 }] });
    await service.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    const once = await measure(made.id);
    await productMeasureRepository.putOnSale(made.id, fixtures.orgId, { questionsAsked: 9, answeredByProduct: 9 }, new Date());
    expect(await measure(made.id)).toEqual(once);
  });

  it("a product on sale before drafts gets a BEFORE_DRAFTS row at its first save, and keeps its row after (spec R13)", async () => {
    const old = await prisma.product.create({
      data: { name: `${PREFIX}old ${suffix()}`, slug: `${PREFIX}old-${suffix()}`, description: "d", price: 1000, categoryId: fixtures.categoryId, thumbnail: PHOTO, weight: 1, orgId: fixtures.orgId },
      select: { id: true, version: true },
    });
    ids.push(old.id);
    expect(await prisma.productMeasure.count({ where: { productId: old.id } })).toBe(0);
    const form = { name: `${PREFIX}old ${suffix()}`, description: "d2", price: 10, categoryId: fixtures.categoryId, weight: 1, orgId: fixtures.orgId, seenVersion: old.version, media: [{ kind: "IMAGE" as const, ref: PHOTO, isThumbnail: true }], stockLocations: [] };
    await service.updateProduct(old.id, form as never, me());
    expect((await measure(old.id)).madeAs).toBe("BEFORE_DRAFTS");
    await service.updateProduct(old.id, { ...form, seenVersion: old.version + 1 } as never, me());
    expect(await prisma.productMeasure.count({ where: { productId: old.id } })).toBe(1);
  });

  it("a sheet makes products on sale with a SPREADSHEET row (spec R12, R13)", async () => {
    const { createProducts } = await import("@server/catalog/bulk/bulk-product.service");
    const location = await prisma.orgAddress.findUniqueOrThrow({ where: { id: fixtures.orgAddressId }, select: { name: true } });
    const name = `${PREFIX}sheet ${suffix()}`;
    const { productIds } = await createProducts(fixtures.orgId, [{
      rowNumber: 2,
      row: { name, description: "d", price: 10, categorySlug: fixtures.categorySlug, weight: 1, factLabels: {}, measurements: {}, tags: [], images: ["a.jpg"], stock: { [location.name]: 1 }, imageUrls: { "a.jpg": PHOTO } } as never,
    }]);
    ids.push(...productIds);
    expect(await measure(productIds[0])).toMatchObject({ madeAs: "SPREADSHEET" });
  });

  it("the saved query runs and counts M2's 7-day cutoff, a removed draft staying in the denominator (programme Q25)", async () => {
    const { readFileSync } = await import("node:fs");
    const org = `${PREFIX}q-${suffix()}`;
    const day = (d: number) => new Date(Date.UTC(2031, 0, d));
    const rows = [
      { qualifiedAt: day(2), putOnSaleAt: day(4) }, // within 7 days
      { qualifiedAt: day(2), putOnSaleAt: day(20) }, // too late
      { qualifiedAt: day(2), removedAt: day(3) }, // removed: in the denominator, not the share
    ];
    await prisma.productMeasure.createMany({ data: rows.map((r, i) => ({ productId: `${org}-${i}`, orgId: org, madeAs: "FORM" as const, startedAt: day(1), ...r })) });
    try {
      const sql = readFileSync("queries/ai-listing-measures.sql", "utf8");
      const m2 = sql.slice(sql.indexOf("-- M2"), sql.indexOf("-- M3")).replace(/^--.*$/gm, "").trim().replace(/;$/, "");
      const out = await prisma.$queryRawUnsafe<Array<{ qualified: bigint; put_on_sale_within_7_days: bigint }>>(
        m2.replace(/:window_start::timestamptz/g, "'2031-01-01'::timestamptz").replace(/:window_end::timestamptz/g, "'2031-02-01'::timestamptz").replace('FROM "ProductMeasure"', `FROM "ProductMeasure" WHERE "orgId" = '${org}' AND TRUE`).replace(/WHERE "orgId" = '[^']*' AND TRUE\s*WHERE/, `WHERE "orgId" = '${org}' AND`),
      );
      expect(out.map((r) => [Number(r.qualified), Number(r.put_on_sale_within_7_days)])).toEqual([[3, 1]]);
    } finally {
      await prisma.productMeasure.deleteMany({ where: { orgId: org } });
    }
  });
});
