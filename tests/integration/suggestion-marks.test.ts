/**
 * ai-listing-assist U4 (D15) against the real schema: a suggestion fills only what is empty and never moves the version
 * (A3), marks are cleared by an edit, Put on sale and a save of a product on sale and kept by "Use this" (A4, A5), a
 * product on sale is unchanged on the server (A5), and nothing but the four fields is ever touched (A7).
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const PREFIX = "marks-";
const PHOTO = "https://placehold.co/600x600";

describe.skipIf(!isDisposableDb)("suggestion marks and applying (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let service: typeof import("@server/catalog/admin.product.service").productsService;
  let catalog: typeof import("@server/catalog/product.service").productService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const ids: string[] = [];
  const writingIds: string[] = [];
  const suffix = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const me = () => ({ userId: fixtures.userId, team: false });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ productsService: service } = await import("@server/catalog/admin.product.service"));
    ({ productService: catalog } = await import("@server/catalog/product.service"));
    fixtures = await ensureFixtures();
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.writing.deleteMany({ where: { id: { in: writingIds } } });
    await prisma.product.deleteMany({ where: { OR: [{ id: { in: ids } }, { name: { startsWith: PREFIX } }] } });
  });

  async function draft(fields: Record<string, unknown> = {}) {
    const made = await service.createDraft(fixtures.orgId, { name: `${PREFIX}${suffix()}`, ...fields } as never, me());
    ids.push(made.id);
    return made;
  }
  /** A settled reply for this product, as the port leaves one. */
  async function reply(productId: string, state: "DONE" | "PARTLY_DROPPED" | "UNKNOWN" | "DROPPED" = "DONE", orgId = fixtures.orgId) {
    const row = await prisma.writing.create({
      data: { idempotencyKey: `${PREFIX}${suffix()}`, purpose: "listing_suggest", orgId, subjectKey: `product:${productId}`, attempt: 1, tier: "standard", promptVersion: "v1", reservedPaise: 100, state },
      select: { id: true },
    });
    writingIds.push(row.id);
    return row.id;
  }
  const row = (id: string) => prisma.product.findUniqueOrThrow({ where: { id }, select: { name: true, description: true, keyFeatures: true, categoryId: true, price: true, weight: true, mrpPaise: true, barcode: true, sku: true, version: true, suggestionMarks: true } });
  const sale = async () => {
    const made = await draft({ name: `${PREFIX}ready ${suffix()}`, description: "Cotton", price: 899, categoryId: fixtures.categoryId, weight: 0.4, media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }], stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }] });
    return made;
  };
  const edit = (id: string, version: number, extra: Record<string, unknown> = {}) =>
    service.updateProduct(id, { name: `${PREFIX}edited ${suffix()}`, description: "Cotton", price: 899, orgId: fixtures.orgId, categoryId: fixtures.categoryId, weight: 0.4, media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }], stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }], seenVersion: version, ...extra } as never, me());

  it("fills only the empty fields of a draft, marks them, and leaves the version alone (spec A3)", async () => {
    const made = await draft({ description: "" });
    const w = await reply(made.id);
    const filled = await catalog.applySuggestion(fixtures.orgId, made.id, w, { name: "Suggested name", description: "Suggested text", keyFeatures: ["Soft", "Light"], categoryId: fixtures.categoryId });
    expect(filled.sort()).toEqual(["categoryId", "description", "keyFeatures"]);
    const after = await row(made.id);
    expect(after).toMatchObject({ description: "Suggested text", keyFeatures: ["Soft", "Light"], categoryId: fixtures.categoryId, version: made.version });
    expect(after.name).toMatch(new RegExp(`^${PREFIX}`));
    expect(after.suggestionMarks).toEqual({ description: w, keyFeatures: w, categoryId: w });
  });

  it("a field the seller filled meanwhile is not replaced; the statement is one under the row's lock (spec A3)", async () => {
    const made = await draft({ keyFeatures: ["Mine"], description: "Mine too" });
    const w = await reply(made.id);
    expect(await catalog.applySuggestion(fixtures.orgId, made.id, w, { description: "Theirs", keyFeatures: ["A"] })).toEqual([]);
    expect(await row(made.id)).toMatchObject({ description: "Mine too", keyFeatures: ["Mine"], suggestionMarks: {} });
  });

  it("a category the seller already chose is not replaced, and the offered one is not marked (spec A3)", async () => {
    const made = await draft({ categoryId: fixtures.categoryId });
    const other = await prisma.category.upsert({ where: { slug: `${PREFIX}other-cat` }, update: {}, create: { slug: `${PREFIX}other-cat`, name: "Marks other", description: "d", heroImage: "/x.jpg" }, select: { id: true } });
    const w = await reply(made.id);
    expect(await catalog.applySuggestion(fixtures.orgId, made.id, w, { categoryId: other.id })).toEqual([]);
    expect(await row(made.id)).toMatchObject({ categoryId: fixtures.categoryId, suggestionMarks: {} });
    await prisma.product.deleteMany({ where: { id: made.id } });
    await prisma.category.delete({ where: { id: other.id } });
  });

  it("a blank name or text counts as empty (spec A3)", async () => {
    const made = await draft({ description: "x" });
    await prisma.product.update({ where: { id: made.id }, data: { name: "   ", description: "  " } });
    const w = await reply(made.id);
    expect((await catalog.applySuggestion(fixtures.orgId, made.id, w, { name: "Named", description: "Written" })).sort()).toEqual(["description", "name"]);
  });

  it("never touches price, MRP, weight, SKU, barcode or stock, even when the reply carries them (spec A7)", async () => {
    const made = await draft({ price: 500, mrp: 800, weight: 0.3, sku: `${PREFIX}${suffix()}`, barcode: "12345678" });
    const before = await row(made.id);
    const w = await reply(made.id);
    await catalog.applySuggestion(fixtures.orgId, made.id, w, { description: "Words", price: 1, mrpPaise: 1, weight: 9, sku: "x", barcode: "99999999", brandId: "b", facts: { a: 1 } } as never);
    const after = await row(made.id);
    expect({ price: after.price, mrp: after.mrpPaise, weight: after.weight, sku: after.sku, barcode: after.barcode }).toEqual({ price: before.price, mrp: before.mrpPaise, weight: before.weight, sku: before.sku, barcode: before.barcode });
  });

  it("changes nothing of a product on sale, or of another shop's draft (spec A5)", async () => {
    const made = await sale();
    const w = await reply(made.id);
    await service.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    await prisma.product.update({ where: { id: made.id }, data: { keyFeatures: [] } });
    const onSale = await row(made.id);
    expect(await catalog.applySuggestion(fixtures.orgId, made.id, w, { name: "Late", description: "Late", keyFeatures: ["x"] })).toEqual([]);
    expect(await row(made.id)).toEqual(onSale);
    const draftId = (await draft({ description: "" })).id;
    expect(await catalog.applySuggestion(fixtures.otherOrgId, draftId, w, { description: "Theirs" })).toEqual([]);
    expect((await row(draftId)).description).toBe(null);
  });

  it("an edit clears its field's mark, and a mark with the same save is kept ('Use this') (spec A4)", async () => {
    const made = await draft({ description: "" });
    const w = await reply(made.id);
    await catalog.applySuggestion(fixtures.orgId, made.id, w, { description: "Suggested", keyFeatures: ["A"], categoryId: fixtures.categoryId });
    const edited = await service.saveDraft(made.id, fixtures.orgId, { seenVersion: made.version, description: "My own words" }, me());
    expect((await row(made.id)).suggestionMarks).toEqual({ keyFeatures: w, categoryId: w });
    const again = await draft({ description: "Typed" });
    const w2 = await reply(again.id);
    await service.saveDraft(again.id, fixtures.orgId, { seenVersion: again.version, description: "Suggested text", suggestionMarks: { description: w2 } }, me());
    expect((await row(again.id)).suggestionMarks).toEqual({ description: w2 });
    await service.saveDraft(made.id, fixtures.orgId, { seenVersion: edited.version, price: 10 }, me());
    expect((await row(made.id)).suggestionMarks).toEqual({ keyFeatures: w, categoryId: w });
  });

  it("a mark must name a settled reply for this product, and a new draft takes none (spec A4)", async () => {
    const made = await draft();
    const other = await draft();
    const [mine, theirs, unknown, dropped, foreign] = [await reply(made.id), await reply(other.id), await reply(made.id, "UNKNOWN"), await reply(made.id, "DROPPED"), await reply(made.id, "DONE", fixtures.otherOrgId)];
    for (const id of [theirs, unknown, dropped, foreign, "not-a-row"]) {
      await expect(service.saveDraft(made.id, fixtures.orgId, { seenVersion: made.version, description: "x", suggestionMarks: { description: id } }, me()), id).rejects.toMatchObject({ status: 400 });
    }
    await expect(service.createDraft(fixtures.orgId, { name: `${PREFIX}${suffix()}`, suggestionMarks: { name: mine } } as never, me())).rejects.toMatchObject({ status: 400 });
    expect((await row(made.id)).suggestionMarks).toEqual({});
    await service.saveDraft(made.id, fixtures.orgId, { seenVersion: made.version, description: "x", suggestionMarks: { description: mine } }, me());
    expect((await row(made.id)).suggestionMarks).toEqual({ description: mine });
  });

  it("Put on sale empties the marks (spec A5)", async () => {
    const made = await sale();
    const w = await reply(made.id);
    const saved = await service.saveDraft(made.id, fixtures.orgId, { seenVersion: made.version, keyFeatures: ["Soft"], suggestionMarks: { keyFeatures: w } }, me());
    expect((await row(made.id)).suggestionMarks).toEqual({ keyFeatures: w });
    const result = await service.putOnSale(made.id, fixtures.orgId, { seenVersion: saved.version }, me());
    expect(result.status).toBe("onSale");
    expect(result).not.toHaveProperty("clearedMarks");
    expect((await row(made.id)).suggestionMarks).toEqual({});
  });

  it("a refused Put on sale keeps the marks (spec A5)", async () => {
    const made = await draft({ name: `${PREFIX}thin ${suffix()}` });
    const w = await reply(made.id);
    await catalog.applySuggestion(fixtures.orgId, made.id, w, { description: "Suggested" });
    expect((await service.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me())).status).toBe("missing");
    expect((await row(made.id)).suggestionMarks).toEqual({ description: w });
  });

  it("saving a product on sale clears its marks, checks any it carries, and stores none of them (spec A5)", async () => {
    const made = await sale();
    const w = await reply(made.id);
    const saved = await service.saveDraft(made.id, fixtures.orgId, { seenVersion: made.version, description: "Cotton", suggestionMarks: { description: w } }, me());
    const put = await service.putOnSale(made.id, fixtures.orgId, { seenVersion: saved.version }, me());
    if (put.status !== "onSale") throw new Error("expected on sale");
    await prisma.product.update({ where: { id: made.id }, data: { suggestionMarks: { name: w } } });
    await expect(edit(made.id, put.product.version, { suggestionMarks: { name: "someone-elses" } })).rejects.toMatchObject({ status: 400 });
    expect((await row(made.id)).suggestionMarks).toEqual({ name: w });
    await edit(made.id, put.product.version, { suggestionMarks: { description: w } });
    expect((await row(made.id)).suggestionMarks).toEqual({});
  });

  it("the team's saves clear and check marks the same way (spec A5)", async () => {
    const { productTeamService: team } = await import("@server/catalog/product-team.service");
    const admin = await prisma.user.upsert({ where: { email: "marks-admin@fixtures.test" }, update: {}, create: { name: "Marks Admin", email: "marks-admin@fixtures.test" }, select: { id: true } });
    const made = await sale();
    const w = await reply(made.id);
    const saved = await service.saveDraft(made.id, fixtures.orgId, { seenVersion: made.version, description: "Cotton" }, me());
    const put = await service.putOnSale(made.id, fixtures.orgId, { seenVersion: saved.version }, me());
    if (put.status !== "onSale") throw new Error("expected on sale");
    await prisma.product.update({ where: { id: made.id }, data: { suggestionMarks: { name: w } } });
    await team.update(made.id, { name: `${PREFIX}team ${suffix()}`, description: "Cotton", price: 899, categoryId: fixtures.categoryId, weight: 0.4, media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }], stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }], seenVersion: put.product.version, reason: "Shop asked", suggestionMarks: { name: w } } as never, admin.id);
    expect((await row(made.id)).suggestionMarks).toEqual({});
  });
});
