/**
 * Release N+1 of listing-drafts, server side (U8, D9 to D13): a draft is made by its first change, autosaved on a
 * version, put on sale under its lock with the slug and the first price made then, and removed with its photographs
 * kept. Every autosave runs quiet; Put on sale does not.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const PREFIX = "drafts-cmd-";
const PHOTO = "https://placehold.co/600x600";

describe.skipIf(!isDisposableDb)("product draft commands (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let service: typeof import("@server/catalog/admin.product.service").productsService;
  let team: typeof import("@server/catalog/product-team.service").productTeamService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  let adminId: string;
  const ids: string[] = [];
  const assetIds: string[] = [];
  const suffix = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const me = () => ({ userId: fixtures.userId, team: false });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ productsService: service } = await import("@server/catalog/admin.product.service"));
    ({ productTeamService: team } = await import("@server/catalog/product-team.service"));
    fixtures = await ensureFixtures();
    adminId = (await prisma.user.upsert({ where: { email: "drafts-cmd-admin@fixtures.test" }, update: {}, create: { name: "Asma Admin", email: "drafts-cmd-admin@fixtures.test" }, select: { id: true } })).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.adminLog.deleteMany({ where: { resourceId: { in: ids } } });
    // A markdown is an offer targeting the product, which holds a Restrict key on it (ADR-0020).
    const mine = { OR: [{ id: { in: ids } }, { name: { startsWith: PREFIX } }] };
    const owned = (await prisma.product.findMany({ where: mine, select: { id: true } })).map((p) => p.id);
    await prisma.promotionTarget.deleteMany({ where: { productId: { in: owned } } });
    await prisma.promotion.deleteMany({ where: { id: { in: owned.map((id) => `mkdn_${id}`) } } });
    await prisma.product.deleteMany({ where: { OR: [{ id: { in: ids } }, { name: { startsWith: PREFIX } }] } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assetIds } } });
  });

  async function draft(fields: Record<string, unknown> = {}) {
    const made = await service.createDraft(fixtures.orgId, { name: `${PREFIX}${suffix()}`, ...fields } as never, me());
    ids.push(made.id);
    return made;
  }
  const row = (id: string) => prisma.product.findUniqueOrThrow({ where: { id }, select: { name: true, slug: true, price: true, weight: true, thumbnail: true, putOnSaleAt: true, madeAsDraft: true, version: true, draftStep: true } });
  const complete = { description: "Cotton", price: 899, categoryId: undefined as string | undefined, weight: 0.4 };

  async function ready(name = `${PREFIX}ready ${suffix()}`) {
    const made = await draft({ name, description: "Cotton", price: 899, categoryId: fixtures.categoryId, weight: 0.4, media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }], stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }] });
    return made;
  }

  it("a create sent twice with one client id makes one draft and answers the same one both times (review: idempotency)", async () => {
    const clientId = crypto.randomUUID();
    const first = await service.createDraft(fixtures.orgId, { name: `${PREFIX}once ${suffix()}`, clientId } as never, me());
    ids.push(first.id);
    const again = await service.createDraft(fixtures.orgId, { name: `${PREFIX}once-again ${suffix()}`, clientId } as never, me());
    expect(first.id).toBe(clientId);
    expect(again).toMatchObject({ id: first.id, version: first.version });
    expect(await prisma.product.count({ where: { id: clientId } })).toBe(1);
  });

  it("two creates racing on one client id make one draft; the loser answers with the winner's (review: idempotency)", async () => {
    const clientId = crypto.randomUUID();
    const [a, b] = await Promise.all([1, 2].map((n) => service.createDraft(fixtures.orgId, { name: `${PREFIX}race${n} ${suffix()}`, clientId } as never, me())));
    ids.push(clientId);
    expect(a.id).toBe(clientId);
    expect(b.id).toBe(clientId);
    expect(await prisma.product.count({ where: { id: clientId } })).toBe(1);
  });

  it("a client id that is another shop's product is refused, and its owner is not named", async () => {
    const mine = await draft();
    await expect(service.createDraft("another-shop", { name: `${PREFIX}steal`, clientId: mine.id } as never, me())).rejects.toThrow("That draft id is already in use.");
  });

  it("a draft made by the first change has no slug and no weight, and is the team's own state (spec A1, A3)", async () => {
    const made = await draft({ name: `${PREFIX}first ${suffix()}`, price: 500 });
    expect(await row(made.id)).toMatchObject({ slug: null, weight: null, putOnSaleAt: null, madeAsDraft: true, price: 50_000, version: 0 });
  });

  it("a request that carries only how the draft was made makes nothing (spec A10)", async () => {
    const before = await prisma.product.count({ where: { orgId: fixtures.orgId } });
    await expect(service.createDraft(fixtures.orgId, { draftStep: "photos", stepChanged: true }, me())).rejects.toThrow(/first change/);
    const source = await prisma.product.create({ data: { name: `${PREFIX}src ${suffix()}`, slug: `${PREFIX}src-${suffix()}`, description: "Source text", price: 100, categoryId: fixtures.categoryId, orgId: fixtures.orgId, thumbnail: PHOTO }, select: { id: true } });
    ids.push(source.id);
    await expect(service.createDraft(fixtures.orgId, { copyFrom: source.id }, me())).rejects.toThrow(/first change/);
    expect(await prisma.product.count({ where: { orgId: fixtures.orgId } })).toBe(before + 1);
  });

  it("one change on a copy makes a draft with the copied description, category and no photos (spec A10)", async () => {
    const source = await prisma.product.create({ data: { name: `${PREFIX}src2 ${suffix()}`, slug: `${PREFIX}src2-${suffix()}`, description: "Copied text", price: 100, categoryId: fixtures.categoryId, orgId: fixtures.orgId, thumbnail: PHOTO, tags: ["a"], media: { create: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true, position: 0 }] } }, select: { id: true } });
    ids.push(source.id);
    const made = await draft({ copyFrom: source.id, name: `${PREFIX}copy ${suffix()}` });
    expect(await prisma.product.findUniqueOrThrow({ where: { id: made.id }, select: { description: true, categoryId: true, tags: true, thumbnail: true, price: true, _count: { select: { media: true } } } }))
      .toMatchObject({ description: "Copied text", categoryId: fixtures.categoryId, tags: ["a"], thumbnail: null, price: null, _count: { media: 0 } });
  });

  it("a copy names no other shop's product and no draft", async () => {
    const other = await prisma.product.create({ data: { name: `${PREFIX}other ${suffix()}`, slug: `${PREFIX}other-${suffix()}`, description: "d", price: 1, categoryId: fixtures.categoryId, orgId: fixtures.otherOrgId, thumbnail: PHOTO }, select: { id: true } });
    ids.push(other.id);
    await expect(service.createDraft(fixtures.orgId, { copyFrom: other.id, name: `${PREFIX}x` }, me())).rejects.toThrow(/not found/i);
    const mine = await draft();
    await expect(service.createDraft(fixtures.orgId, { copyFrom: mine.id, name: `${PREFIX}y` }, me())).rejects.toThrow(/not found/i);
  });

  it("a save adopts the version it returns, so its own saves never conflict (spec A15)", async () => {
    const made = await draft();
    const one = await service.saveDraft(made.id, fixtures.orgId, { seenVersion: made.version, price: 100 }, me());
    const two = await service.saveDraft(made.id, fixtures.orgId, { seenVersion: one.version, price: 200 }, me());
    expect([one.version, two.version]).toEqual([1, 2]);
    expect((await row(made.id)).price).toBe(20_000);
  });

  it("a save from an older version is refused naming who changed it, and writes nothing (spec A15)", async () => {
    const made = await draft({ price: 100 });
    await service.saveDraft(made.id, fixtures.orgId, { seenVersion: 0, price: 200 }, { userId: adminId, team: false });
    const stale = service.saveDraft(made.id, fixtures.orgId, { seenVersion: 0, price: 999 }, me());
    await expect(stale).rejects.toMatchObject({ status: 409, field: "seenVersion" });
    await expect(stale).rejects.toThrow(/Asma Admin changed this product/);
    // A draft's own words (ux.md S2 Refused): the form puts the newest copy back with the seller's changes marked.
    await expect(stale).rejects.toThrow(/You're seeing the newest copy, with your own changes put back and marked\. Check them, then carry on\.$/);
    expect((await row(made.id)).price).toBe(20_000);
  });

  it("a SKU the shop already uses is that field's error and writes nothing (spec R15, A14)", async () => {
    const sku = `DRAFT-${suffix()}`.slice(0, 30);
    await draft({ sku });
    const second = await draft({ name: `${PREFIX}second ${suffix()}` });
    const refused = service.saveDraft(second.id, fixtures.orgId, { seenVersion: 0, sku, price: 777 }, me());
    await expect(refused).rejects.toMatchObject({ status: 409, field: "sku" });
    // Named as ux.md's copy deck has it, with the other product's name, so the reason reads at the field (R15).
    await expect(refused).rejects.toThrow(new RegExp(`^${sku} is already used by ".+" in your shop\\. Pick another, or leave it empty\\.$`));
    expect(await row(second.id)).toMatchObject({ price: null, version: 0 });
  });

  it("a save of another shop's draft finds nothing", async () => {
    const made = await draft();
    await expect(service.saveDraft(made.id, fixtures.otherOrgId, { seenVersion: 0, price: 1 }, me())).rejects.toMatchObject({ status: 404 });
  });

  it("a draft opens at the step it was last left at, from any device (Q24)", async () => {
    const made = await draft({ draftStep: "price" });
    await service.saveDraft(made.id, fixtures.orgId, { seenVersion: 0, draftStep: "details" }, me());
    expect((await row(made.id)).draftStep).toBe("details");
  });

  it("Put on sale with no weight lists it, stays a draft, and writes no slug (spec A3)", async () => {
    const made = await draft({ name: `${PREFIX}noweight ${suffix()}`, description: "Cotton", price: 899, categoryId: fixtures.categoryId, media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }], stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 2 }] });
    const result = await service.putOnSale(made.id, fixtures.orgId, { seenVersion: 0 }, me());
    expect(result).toEqual({ status: "missing", missing: ["weight"] });
    expect(await row(made.id)).toMatchObject({ slug: null, putOnSaleAt: null, version: 0 });
  });

  it("an empty draft lists all seven in programme Q12's order, and with no pickup address says why for stock (S3, Q29)", async () => {
    const orgWithout = await prisma.org.upsert({ where: { code: "DRAFTNOADDR" }, update: {}, create: { code: "DRAFTNOADDR", handle: "draft-no-addr", name: "No Address Shop", email: "draft-no-addr@example.invalid" }, select: { id: true } });
    const made = await service.createDraft(orgWithout.id, { name: `${PREFIX}bare ${suffix()}` }, me());
    ids.push(made.id);
    try {
      const result = await service.putOnSale(made.id, orgWithout.id, { seenVersion: 0 }, me());
      expect(result).toEqual({ status: "missing", missing: ["photo", "category", "price", "stock", "weight", "description"], reason: "no_pickup_address" });
    } finally {
      await prisma.product.deleteMany({ where: { id: made.id } });
    }
  });

  it("a complete draft goes on sale with a slug from the name it has now and a first price entry (spec A4)", async () => {
    const made = await ready(`${PREFIX}Final Name ${suffix()}`);
    const result = await service.putOnSale(made.id, fixtures.orgId, { seenVersion: 0 }, me());
    expect(result.status).toBe("onSale");
    const after = await row(made.id);
    expect(after).toMatchObject({ putOnSaleAt: expect.any(Date), draftStep: null, version: 1 });
    expect(after.slug).toMatch(/^drafts-cmd-final-name-/);
    expect(await prisma.productPriceHistory.findMany({ where: { productId: made.id }, select: { pricePaise: true } })).toEqual([{ pricePaise: 89_900 }]);
  });

  it("three renames and five price changes give one address and one price entry (spec A6)", async () => {
    const made = await ready(`${PREFIX}one ${suffix()}`);
    let version = made.version;
    for (const name of [`${PREFIX}two ${suffix()}`, `${PREFIX}three ${suffix()}`, `${PREFIX}Last ${suffix()}`]) {
      version = (await service.saveDraft(made.id, fixtures.orgId, { seenVersion: version, name }, me())).version;
    }
    for (const price of [101, 102, 103, 104, 105]) {
      version = (await service.saveDraft(made.id, fixtures.orgId, { seenVersion: version, price }, me())).version;
    }
    expect(await prisma.productPriceHistory.count({ where: { productId: made.id } })).toBe(0);
    await service.putOnSale(made.id, fixtures.orgId, { seenVersion: version }, me());
    expect((await row(made.id)).slug).toMatch(/^drafts-cmd-last-/);
    expect(await prisma.productPriceHistory.findMany({ where: { productId: made.id }, select: { pricePaise: true } })).toEqual([{ pricePaise: 10_500 }]);
  });

  it("two drafts with one name get two addresses (D12)", async () => {
    const name = `${PREFIX}twin ${suffix()}`;
    const a = await ready(name);
    const b = await ready(name);
    await service.putOnSale(a.id, fixtures.orgId, { seenVersion: 0 }, me());
    await service.putOnSale(b.id, fixtures.orgId, { seenVersion: 0 }, me());
    const [x, y] = [await row(a.id), await row(b.id)];
    expect(x.slug).not.toBe(y.slug);
  });

  it("two different drafts put on sale together under one name both go, with distinct addresses (D12)", async () => {
    const name = `${PREFIX}race ${suffix()}`;
    const [a, b] = [await ready(name), await ready(name)];
    const both = await Promise.all([a, b].map((d) => service.putOnSale(d.id, fixtures.orgId, { seenVersion: 0 }, me())));
    expect(both.map((r) => r.status)).toEqual(["onSale", "onSale"]);
    expect((await row(a.id)).slug).not.toBe((await row(b.id)).slug);
  });

  it("zero stock goes on sale, and shows as out of stock (spec A5)", async () => {
    const made = await ready();
    const result = await service.putOnSale(made.id, fixtures.orgId, { seenVersion: 0 }, me());
    expect(result).toMatchObject({ status: "onSale", product: { stock: 0 } });
  });

  it("a second tap finds it on sale and says so; it moves nothing (H6, ux S4)", async () => {
    const made = await ready();
    await service.putOnSale(made.id, fixtures.orgId, { seenVersion: 0 }, me());
    await expect(service.putOnSale(made.id, fixtures.orgId, { seenVersion: 0 }, me())).rejects.toMatchObject({ status: 409, message: "This is already on sale." });
    expect((await row(made.id)).version).toBe(1);
  });

  it("two taps at once put it on sale once (H6)", async () => {
    const made = await ready();
    const both = await Promise.allSettled([
      service.putOnSale(made.id, fixtures.orgId, { seenVersion: 0 }, me()),
      service.putOnSale(made.id, fixtures.orgId, { seenVersion: 0 }, me()),
    ]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await row(made.id)).version).toBe(1);
  });

  it("a Put on sale from an older version is the conflict, and nothing goes on sale (spec A15, ux S4)", async () => {
    const made = await ready();
    await service.saveDraft(made.id, fixtures.orgId, { seenVersion: 0, price: 123 }, { userId: adminId, team: false });
    await expect(service.putOnSale(made.id, fixtures.orgId, { seenVersion: 0 }, me())).rejects.toMatchObject({ status: 409, field: "seenVersion" });
    expect((await row(made.id)).putOnSaleAt).toBeNull();
  });

  it("a sale price typed beside the price becomes a markdown once it is on sale, and one at or above the price stops Put on sale (Q20, Q32)", async () => {
    const above = await ready();
    await expect(service.putOnSale(above.id, fixtures.orgId, { seenVersion: 0, salePrice: 900 }, me())).rejects.toMatchObject({ field: "salePrice", message: "The sale price must be below the price." });
    expect((await row(above.id)).putOnSaleAt).toBeNull();
    const made = await ready();
    await service.putOnSale(made.id, fixtures.orgId, { seenVersion: 0, salePrice: 700 }, me());
    const { promotionService } = await import("@server/promotions/promotion.service");
    expect(await promotionService.productMarkdownPaise(made.id)).toBe(70_000);
  });

  it("removing a draft asks nothing of its photographs: they stay in the library, and the measure of it is not touched (spec A7)", async () => {
    const asset = await prisma.mediaAsset.create({ data: { orgId: fixtures.orgId, kind: "IMAGE", source: "UPLOAD", state: "READY", ref: `${PHOTO}?${suffix()}`, objectKey: `drafts-cmd/${suffix()}`, mimeType: "image/jpeg", bytes: 10, width: 10, height: 10 }, select: { id: true, ref: true } });
    assetIds.push(asset.id);
    const made = await draft({ media: [{ kind: "IMAGE", ref: asset.ref, isThumbnail: true }] });
    expect(await prisma.productMedia.count({ where: { productId: made.id, assetId: asset.id } })).toBe(1);
    expect(await service.removeDraft(made.id, fixtures.orgId)).toEqual({ removed: true });
    expect(await prisma.product.count({ where: { id: made.id } })).toBe(0);
    expect(await prisma.mediaAsset.count({ where: { id: asset.id } })).toBe(1);
  });

  it("removing a draft already removed is success, and one put on sale is refused in words (spec A7, ux S5)", async () => {
    const made = await draft();
    await service.removeDraft(made.id, fixtures.orgId);
    expect(await service.removeDraft(made.id, fixtures.orgId)).toEqual({ removed: false });
    const sold = await ready();
    await service.putOnSale(sold.id, fixtures.orgId, { seenVersion: 0 }, me());
    await expect(service.removeDraft(sold.id, fixtures.orgId)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("Archive it instead") });
    expect(await prisma.product.count({ where: { id: sold.id } })).toBe(1);
  });

  it("the save of a product on sale refuses a draft, and the draft save refuses one on sale (D13)", async () => {
    const made = await ready();
    await expect(service.updateProduct(made.id, { name: "x", price: 1, orgId: fixtures.orgId, categoryId: fixtures.categoryId, weight: 1, media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }], stockLocations: [], seenVersion: 0 }, me())).rejects.toThrow(/draft save/i);
    await service.putOnSale(made.id, fixtures.orgId, { seenVersion: 0 }, me());
    await expect(service.saveDraft(made.id, fixtures.orgId, { seenVersion: 1, price: 5 }, me())).rejects.toMatchObject({ status: 409 });
  });

  it("the team's draft is a draft the shop sees, and its Put on sale appears in the shop's history like a team edit (spec A9)", async () => {
    const made = await team.createDraft(fixtures.orgId, { name: `${PREFIX}team ${suffix()}`, description: "Cotton", price: 899, categoryId: fixtures.categoryId, weight: 0.4, media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }], stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 3 }], reason: "Shop asked us to list it" } as never, adminId);
    ids.push(made.id);
    expect(await prisma.product.findUniqueOrThrow({ where: { id: made.id }, select: { putOnSaleAt: true, teamEditedAt: true, madeAsDraft: true } })).toMatchObject({ putOnSaleAt: null, teamEditedAt: expect.any(Date), madeAsDraft: true });
    const result = await team.putOnSale(made.id, { seenVersion: 0, reason: "Photos checked" }, adminId);
    expect(result.status).toBe("onSale");
    const history = await team.history(made.id, fixtures.orgId);
    expect(history.map((h) => [h.created, h.putOnSale, h.reason])).toEqual(expect.arrayContaining([[false, true, "Photos checked"], [true, false, "Shop asked us to list it"]]));
  });

  it("a team save writes under the product's own shop, whatever shop the request thinks of (Invariant 4)", async () => {
    const other = await prisma.product.create({ data: { orgId: fixtures.otherOrgId, name: `${PREFIX}theirs ${suffix()}`, putOnSaleAt: null, madeAsDraft: true, weight: null }, select: { id: true } });
    ids.push(other.id);
    const saved = await team.saveDraft(other.id, { seenVersion: 0, price: 321 }, adminId);
    expect(saved.version).toBe(1);
    expect(await prisma.product.findUniqueOrThrow({ where: { id: other.id }, select: { orgId: true, price: true } })).toEqual({ orgId: fixtures.otherOrgId, price: 32_100 });
  });
});
