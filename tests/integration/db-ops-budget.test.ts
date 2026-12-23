/**
 * Billed-operations budgets: every SQL statement is one billed operation on
 * Prisma Postgres, so each repository call carries a query budget that a
 * regression (a new include, a lost select, a filter that re-queries) will bust.
 *
 * Counting works through the PRISMA_LOG_QUERIES instrument in
 * server/shared/prisma.ts — set before the client module loads, spied via
 * console.log. Request-level deduplication (React cache) is invisible here
 * because vitest has no request scope: these are per-call budgets, and a
 * rendered page pays less than their sum.
 *
 * Budgets are exact today. The PRODUCT_INCLUDE reads run relationLoadStrategy
 * "join" (one LATERAL JOIN), so a budget of 1 is the contract: a bust means the
 * join strategy silently stopped applying — a regeneration without the
 * relationJoins preview flag does exactly that. Only ever raise a budget with a
 * reason written next to it.
 *
 * Needs the seeded local database (see docs/OPERATIONS.md); skips anywhere else
 * so CI and metered environments never pay for or depend on it.
 *
 * Every budget here is an upper bound, so an instrument that counts nothing
 * passes all of them. It did: a static import of the client in
 * tests/helpers/test-db.ts ran before this file's env assignment, so the client
 * was built without the query listener and all eight budgets read zero. The
 * first test below is what makes that impossible to repeat.
 */
import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll, vi, type MockInstance } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

process.env.PRISMA_LOG_QUERIES = "1";


// Statements counted since the last reset — one prisma:query line each.
let queryCount = 0;
let spy: MockInstance;

async function countQueries(run: () => Promise<unknown>): Promise<number> {
  queryCount = 0;
  await run();
  return queryCount;
}

describe.skipIf(!isDisposableDb)("db ops budgets", () => {
  let productsRepository: typeof import("@server/catalog/product.read.repository").productsRepository;
  let categoryRepository: typeof import("@server/catalog/category.read.repository").categoryRepository;
  let promotionRepository: typeof import("@server/promotions/promotion.repository").promotionRepository;
  let productSlug: string;

  beforeAll(async () => {
    spy = vi.spyOn(console, "log").mockImplementation((...args) => {
      if (typeof args[0] === "string" && args[0].startsWith("prisma:query")) queryCount++;
    });
    ({ productsRepository } = await import("@server/catalog/product.read.repository"));
    ({ categoryRepository } = await import("@server/catalog/category.read.repository"));
    ({ promotionRepository } = await import("@server/promotions/promotion.repository"));
    // Any seeded product works; budgets don't depend on which.
    const heroes = await productsRepository.getHeroProducts(1);
    productSlug = heroes[0]?.slug ?? "rose-musk-blend";
  });

  let assetId: string | null = null;
  let orgRestore: { id: string; updatedAt: Date } | null = null;
  let draftId: string | null = null;
  const batchDraftIds: string[] = [];
  const makeAssetIds: string[] = [];
  // Measured at 13.4 per group counting BEGIN and COMMIT and the job's own reads; the TRD's 9 counted the transaction's body alone.
  const BATCH_DRAFT_STATEMENTS = 14;

  afterAll(async () => {
    const { prisma } = await import("@server/shared/prisma");
    if (draftId) await prisma.product.deleteMany({ where: { id: draftId } });
    if (batchDraftIds.length) await prisma.product.deleteMany({ where: { id: { in: batchDraftIds } } });
    if (makeAssetIds.length) await prisma.mediaAsset.deleteMany({ where: { id: { in: makeAssetIds } } });
    if (assetId) await prisma.mediaAsset.deleteMany({ where: { id: assetId } });
    if (orgRestore) await prisma.org.update({ where: { id: orgRestore.id }, data: { updatedAt: orgRestore.updatedAt } });
    spy?.mockRestore();
  });

  // Before any budget, proof there is something to budget. An upper bound over a dead
  // instrument is an assertion that cannot fail, which is worse than no assertion at all.
  it("is actually counting statements", async () => {
    const n = await countQueries(() => productsRepository.getHeroProducts(1));
    expect(n, "PRISMA_LOG_QUERIES is not reaching the client").toBeGreaterThan(0);
  });

  it("getProductBySlug stays within budget", async () => {
    const n = await countQueries(() => productsRepository.getProductBySlug(productSlug));
    expect(n).toBeLessThanOrEqual(1); // one LATERAL JOIN
  });

  it("getHeroProducts stays within budget", async () => {
    const n = await countQueries(() => productsRepository.getHeroProducts(6));
    expect(n).toBeLessThanOrEqual(1); // one LATERAL JOIN
  });

  it("getSimilarProducts stays within budget", async () => {
    const n = await countQueries(() => productsRepository.getSimilarProducts(productSlug, 4));
    expect(n).toBeLessThanOrEqual(1); // one LATERAL JOIN
  });

  it("searchProducts is one lean query — a suggestion row is not a product page", async () => {
    const n = await countQueries(() => productsRepository.searchProducts("a", 5));
    expect(n).toBeLessThanOrEqual(1);
  });

  it("every category read shape costs at most one query", async () => {
    expect(await countQueries(() => categoryRepository.list())).toBeLessThanOrEqual(1);
    expect(await countQueries(() => categoryRepository.listTree())).toBeLessThanOrEqual(1);
    expect(await countQueries(() => categoryRepository.findBySlug("abayas"))).toBeLessThanOrEqual(1);
    expect(await countQueries(() => categoryRepository.listForPicker())).toBeLessThanOrEqual(1);
  });

  it("the price context pair stays two queries", async () => {
    const now = new Date();
    const n = await countQueries(async () => {
      await promotionRepository.listLive(now);
      await promotionRepository.categoryParents();
    });
    expect(n).toBeLessThanOrEqual(2); // listLive joins its targets (1) + parents (1)
  });

  it("dashboard stats aggregate in the database, not JS", async () => {
    const { adminDashboardRepository } = await import("@server/analytics/dashboard.repository");
    // 4 revenue windows + 1 status groupBy + 1 product row-set + 3 user counts.
    const n = await countQueries(() => adminDashboardRepository.getDashboardStats());
    expect(n).toBeLessThanOrEqual(9);
  });

  it("getOfferProducts stays within budget", async () => {
    // 3 for the price context (no request dedupe in vitest) + 1 joined product
    // read. On a rendered page the context is request-shared, so the real
    // marginal cost is the product read alone. Raised 3 → 4 by offers-hardening D4:
    // the context now carries each shop's discount ceiling, one two-column read.
    const n = await countQueries(() => productsRepository.getOfferProducts(4));
    expect(n).toBeLessThanOrEqual(4);
  });

  // listing-drafts D15: a busy shop autosaves about ten times a minute, so each save is a bounded, quiet round trip.
  it("one draft autosave stays within its statement budget (listing-drafts D15, Q35)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { productsService } = await import("@server/catalog/admin.product.service");
    const { orgId, userId, orgAddressId } = await ensureFixtures();
    const editor = { userId, team: false };
    const made = await productsService.createDraft(orgId, { name: `dob-draft-${Date.now()}` }, editor);
    draftId = made.id;
    // The usual save: a field or two. BEGIN, lock, update, COMMIT.
    const typed = await countQueries(() => productsService.saveDraft(made.id, orgId, { seenVersion: 0, name: "dob-draft-renamed", price: 120 }, editor));
    expect(typed).toBeLessThanOrEqual(7);
    // The heaviest: stock and answers in one save. It is over D15's 7 because the service reads before it opens the
    // transaction (the shop's locations, the product's stored answers, the category tree) and the stock row costs a
    // delete and an upsert; D15 drew 7 before the service existed. The budget is the measured 10 (Q35), plus the measure row's one statement (Q38).
    const heavy = await countQueries(() => productsService.saveDraft(made.id, orgId, {
      seenVersion: 1, weight: 0.4, description: "Cotton", stockLocations: [{ orgAddressId, quantity: 3 }], facts: {}, measurements: {},
    }, editor));
    // 10 before U9; the measure row's one statement after commit (D14) makes it 11 (Q38). A plain save stays within 7.
    expect(heavy).toBeLessThanOrEqual(11);
    await prisma.product.deleteMany({ where: { id: made.id } });
    draftId = null;
  });

  // listing-chat D12: a set is at most 6 statements beyond its product command (the replay read, the undo row, the message, lastMessageAt, the measure).
  it("a chat set stays within 6 statements beyond the draft save it makes (listing-chat D12)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { productsService } = await import("@server/catalog/admin.product.service");
    const { chatSetService } = await import("@server/listing/chat/chat-set.service");
    const { productChangeService } = await import("@server/catalog/product-change.service");
    const { chatService } = await import("@server/listing/chat/chat.service");
    const { orgId, userId } = await ensureFixtures();
    const editor = { userId, team: false };
    const made = await productsService.createDraft(orgId, { name: `dob-chat-${Date.now()}`, price: 120 }, editor);
    const bare = await productsService.createDraft(orgId, { name: `dob-chat-bare-${Date.now()}`, price: 120 }, editor);
    try {
      await chatService.ensure(orgId, made.id);
      const command = await countQueries(async () => {
        const basis = await productChangeService.changeBasis(bare.id, orgId);
        await productChangeService.saveChange(basis, { seenVersion: bare.version, fields: { name: "dob-chat-renamed" } }, editor);
      });
      const set = await countQueries(() => chatSetService.save(orgId, made.id, { setId: crypto.randomUUID(), setKind: "ANSWERS", seenVersion: made.version, fields: { name: "dob-chat-renamed" } }, editor));
      expect(command, "the product command alone is being counted").toBeGreaterThan(0);
      expect(set - command).toBeLessThanOrEqual(6);
    } finally {
      await prisma.product.deleteMany({ where: { id: { in: [made.id, bare.id] } } });
    }
  });

  // bulk-photo-drop D6: the device checks every 5 seconds, so the check is one statement and a full read of 20 rows is a handful.
  it("an unchanged batch check is one statement, and a full read of 20 rows stays within 8 (bulk-photo-drop D6, H5)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { batchService } = await import("@server/listing/bulk/batch.service");
    const { makeDraft } = await import("../helpers/draft-fixture");
    const { orgId } = await ensureFixtures();
    await prisma.listingBatch.deleteMany({ where: { orgId } });
    const { id } = await batchService.start(orgId);
    const made = await Promise.all(Array.from({ length: 20 }, (_, i) => makeDraft(orgId, { name: `dob-batch-${i}-${Date.now()}` })));
    batchDraftIds.push(...made.map((m) => m.id));
    await prisma.listingBatchGroup.createMany({ data: made.map((m, i) => ({ batchId: id, position: i, label: `g${i}`, productId: m.id, suggestion: "DONE" as const })) });
    await prisma.listingBatch.update({ where: { id }, data: { state: "QUEUE", version: { increment: 1 } } });
    const full = await batchService.current(orgId);
    if (!("batch" in full) || full.batch === null) throw new Error("no batch");
    expect(full.batch.rows).toHaveLength(20);

    const unchanged = await countQueries(() => batchService.current(orgId, full.batch!.version));
    expect(unchanged).toBe(1);
    const read = await countQueries(() => batchService.current(orgId));
    expect(read).toBeLessThanOrEqual(8);
    await prisma.listingBatch.deleteMany({ where: { orgId } });
  });

  // bulk-photo-drop D5: each group is one transaction of its own; the job's reads (a claim, a group, its photos) come before it.
  it("making 20 drafts from a batch stays within 14 statements a draft all told (bulk-photo-drop D5)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { makeService } = await import("@server/listing/bulk/make.service");
    const { mediaAssetRepository } = await import("@server/catalog/media-asset.repository");
    const { orgId, userId } = await ensureFixtures();
    await prisma.listingBatch.deleteMany({ where: { orgId } });
    const batch = await prisma.listingBatch.create({ data: { orgId, state: "GROUPED" } });
    const stamp = Date.now().toString(36);
    for (let i = 0; i < 20; i++) {
      const key = `dob-make/${stamp}/${i}.webp`;
      const asset = await mediaAssetRepository.createReady({ orgId, uploaderId: userId, ref: `https://media.test/${key}`, objectKey: key, mimeType: "image/webp", bytes: 1000, width: 1200, height: 1200 });
      makeAssetIds.push(asset.id);
      await prisma.listingBatchGroup.create({ data: { batchId: batch.id, position: i, label: `g${i}`, photoAssetIds: [asset.id] } });
    }
    await makeService.request(orgId, batch.id);
    const n = await countQueries(() => makeService.run(orgId, batch.id));
    const groups = await prisma.listingBatchGroup.findMany({ where: { batchId: batch.id }, select: { productId: true } });
    batchDraftIds.push(...groups.flatMap((g) => (g.productId ? [g.productId] : [])));
    expect(groups.filter((g) => g.productId)).toHaveLength(20);
    // Per group, inside its transaction: lock, group, sibling check, product, media rows, assets, answers, group update, version, enqueue; outside: claim read, group read, photo refs, measure row.
    expect(n).toBeLessThanOrEqual(20 * BATCH_DRAFT_STATEMENTS + 10);
    await prisma.listingBatch.deleteMany({ where: { orgId } });
  });

  // sale-preview D1: the device asks again when the draft's version changes, at most once in 5 seconds, so the read is a handful of statements.
  it("where it will sell stays within 8 statements (7 today) for a draft with two marketplaces and a feed on (sale-preview D1)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { sellPlacesService } = await import("@server/channels/sell-places.service");
    const { makeDraft } = await import("../helpers/draft-fixture");
    const { orgId } = await ensureFixtures();
    const made = await makeDraft(orgId, { name: `dob-sell-${Date.now()}`, description: "Soft nida." });
    const connections = await Promise.all((["amazon", "flipkart"] as const).map((channel) =>
      prisma.channelConnection.upsert({ where: { orgId_channel: { orgId, channel } }, create: { orgId, channel, state: "CONNECTED", externalAccountId: `dob-${channel}`, refreshToken: "sealed-test" }, update: { state: "CONNECTED" }, select: { id: true } })));
    await prisma.orgChannel.upsert({ where: { orgId_channel: { orgId, channel: "google" } }, create: { orgId, channel: "google", enabled: true }, update: { enabled: true } });
    try {
      await sellPlacesService.forProduct(orgId, made.id);
      const read = await countQueries(() => sellPlacesService.forProduct(orgId, made.id));
      expect(read, "the read is being counted").toBeGreaterThan(0);
      expect(read).toBeLessThanOrEqual(8);
    } finally {
      await prisma.channelConnection.deleteMany({ where: { id: { in: connections.map((c) => c.id) } } });
      await prisma.orgChannel.deleteMany({ where: { orgId, channel: "google" } });
      await prisma.product.deleteMany({ where: { id: made.id } });
    }
  });

  // The query event fires only once a statement has run, so a refusal that counts zero statements never reached the database.
  it("with no listener, the quiet scope refuses another table and an asset update before either runs (listing-drafts D9)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { inQuietScope, QuietWriteRefused } = await import("@server/shared/quiet-writes");
    const { orgId } = await ensureFixtures();
    const asset = await prisma.mediaAsset.create({ data: { kind: "IMAGE", ref: `dob-${Date.now()}`, source: "UPLOAD", orgId }, select: { id: true, ref: true } });
    assetId = asset.id;
    const orgBefore = await prisma.org.findUniqueOrThrow({ where: { id: orgId }, select: { updatedAt: true } });
    orgRestore = { id: orgId, updatedAt: orgBefore.updatedAt };

    // The scope without the loud retry, which would run the statement for real. Nothing here installs a listener.
    const refuse = (write: () => Promise<unknown>) =>
      countQueries(() => inQuietScope("draft-1", write).then(
        () => { throw new Error("not refused"); },
        (e: unknown) => { if (!(e instanceof QuietWriteRefused)) throw e; },
      ));

    expect(await refuse(() => prisma.org.update({ where: { id: orgId }, data: { updatedAt: new Date(0) } }))).toBe(0);
    expect(await refuse(() => prisma.mediaAsset.update({ where: { id: asset.id }, data: { ref: "changed" } }))).toBe(0);
    expect((await prisma.org.findUniqueOrThrow({ where: { id: orgId }, select: { updatedAt: true } })).updatedAt).toEqual(orgBefore.updatedAt);
    expect((await prisma.mediaAsset.findUniqueOrThrow({ where: { id: asset.id }, select: { ref: true } })).ref).toBe(asset.ref);
  });
});
