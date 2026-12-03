/**
 * The WhatsApp catalogue made, attached and kept in step against a real database, Meta stubbed at the
 * transport (whatsapp-catalogue unit 2, D2, D4, D6, D8): only changed items go, refusals keep Meta's
 * reason while the rest go live, an archived product is taken off, and a disconnected number is left alone.
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { MetaError } from "@server/channels/providers/meta/errors";

const RUN = Date.now();
const WABA = `31${RUN}`;
const PHONE = `41${RUN}`;
const OWNER = `51${RUN}`;
const CATALOGUE = `61${RUN}`;

type Answer = { status: number; body: unknown };
const OK: Answer = { status: 200, body: { success: true } };
const FINISHED: Answer = { status: 200, body: { data: [{ status: "finished", errors: [] }] } };

function transport(answers: Record<string, Answer | Answer[]>) {
  const calls: Array<{ url: string; method: string; body: string | null }> = [];
  const fn = async (url: string, init: RequestInit) => {
    calls.push({ url, method: String(init.method), body: typeof init.body === "string" ? init.body : null });
    const key = Object.keys(answers).find((k) => url.includes(k));
    if (!key) throw new Error(`unexpected call ${url}`);
    const entry = answers[key];
    const answer = Array.isArray(entry) ? (entry.length > 1 ? entry.shift()! : entry[0]) : entry;
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json" } });
  };
  /** Every request each items_batch call carried. */
  const batches = () =>
    calls
      .filter((c) => c.url.includes("/items_batch"))
      .map((c) => (JSON.parse(c.body ?? "{}") as { requests: Array<{ method: string; data: Record<string, unknown> }> }).requests);
  return { fn, calls, batches };
}

const meta = (overrides: Record<string, Answer | Answer[]> = {}) =>
  transport({
    [`/${WABA}/product_catalogs`]: [{ status: 200, body: { data: [] } }, OK],
    [`/${OWNER}/owned_product_catalogs`]: [{ status: 200, body: { data: [] } }, { status: 200, body: { id: CATALOGUE } }],
    [`/${WABA}?`]: { status: 200, body: { owner_business_info: { id: OWNER } } },
    "/whatsapp_commerce_settings": OK,
    "/items_batch": { status: 200, body: { handles: ["h1"] } },
    "/check_batch_request_status": FINISHED,
    ...overrides,
  });

describe.skipIf(!isDisposableDb)("WhatsApp catalogue begin and sync (local db)", () => {
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  let orgId = "";
  let connectionId = "";

  beforeAll(async () => {
    fixtures = await ensureFixtures();
    vi.stubEnv("META_APP_ID", "1000000003");
    vi.stubEnv("META_APP_SECRET", "whatsapp-catalogue-secret-long");
    const { prisma } = await import("@server/shared/prisma");
    const org = await prisma.org.create({
      data: { code: `WAC${RUN}`, handle: `wa-catalogue-${RUN}`, name: "Catalogue Test Shop", email: `wac${RUN}@example.invalid`, profile: { create: {} }, listingDefaults: { create: {} } },
      select: { id: true },
    });
    orgId = org.id;
    await prisma.orgFeature.create({ data: { orgId, feature: "social_selling", enabled: true } });
  });

  beforeEach(async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { encryptSecret } = await import("@server/shared/crypto");
    connectionId = (
      await prisma.channelConnection.create({
        data: {
          orgId, channel: "whatsapp", state: "CONNECTED", externalBusinessId: WABA, externalPhoneId: PHONE, externalAccountKind: "cloud",
          accessToken: encryptSecret("EAAGbusiness-token-value"), connectedById: fixtures.userId, connectedAt: new Date(),
        },
        select: { id: true },
      })
    ).id;
  });

  afterEach(async () => {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.deleteMany({ where: { orgId } });
    await prisma.product.deleteMany({ where: { orgId } });
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = ${orgId}`;
  });

  afterAll(async () => {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.orgFeature.deleteMany({ where: { orgId } });
    await prisma.org.delete({ where: { id: orgId } }).catch(() => undefined);
    vi.unstubAllEnvs();
  });

  async function service(t: ReturnType<typeof transport>) {
    const { whatsappCatalogueService } = await import("@server/channels/whatsapp-catalogue/catalogue-sync.service");
    const { whatsappCatalogueApi } = await import("@server/channels/providers/meta/whatsapp-catalogue");
    const { createGraphClient } = await import("@server/channels/providers/meta/graph-client");
    return whatsappCatalogueService(whatsappCatalogueApi(createGraphClient({ transport: t.fn })), async () => undefined);
  }

  let n = 0;
  async function aProduct(opts: { price?: number; description?: string; photos?: Array<{ ai?: boolean }> } = {}) {
    const { prisma } = await import("@server/shared/prisma");
    const name = `wac-${RUN}-${++n}`;
    const product = await prisma.product.create({
      data: {
        name, slug: name, description: opts.description ?? "A real description", price: opts.price ?? 49_900, weight: 1,
        thumbnail: "https://cdn.example.invalid/x.jpg", categoryId: fixtures.categoryId, orgId,
        stockLocations: { create: { orgAddressId: fixtures.orgAddressId, quantity: 5 } },
      },
      select: { id: true },
    });
    for (const [position, photo] of (opts.photos ?? [{}]).entries()) {
      const asset = photo.ai
        ? await prisma.mediaAsset.create({ data: { orgId, kind: "IMAGE", state: "READY", source: "DERIVED", ref: `https://cdn.example.invalid/ai-${name}.jpg`, objectKey: `k/${name}/${position}`, mimeType: "image/jpeg", bytes: 1, transform: { tool: "STYLED" } }, select: { id: true } })
        : null;
      await prisma.productMedia.create({
        data: { productId: product.id, kind: "IMAGE", ref: `https://cdn.example.invalid/${name}-${position}.jpg`, position, assetId: asset?.id ?? null },
      });
    }
    return product.id;
  }

  async function items() {
    const { prisma } = await import("@server/shared/prisma");
    return await prisma.catalogueItem.findMany({ where: { connectionId }, select: { productId: true, state: true, reasonCode: true, metaReason: true } });
  }

  async function begun(t = meta()) {
    const catalogue = await service(t);
    expect(await catalogue.begin(connectionId)).toBe("queued");
    return catalogue;
  }

  it("makes and attaches our catalogue when the number has none, switches catalogue and cart on, and asks for a sync (D6, Q5)", async () => {
    const t = meta();
    await begun(t);
    const { prisma } = await import("@server/shared/prisma");
    expect(await prisma.whatsAppCatalogue.findUnique({ where: { connectionId } })).toMatchObject({ catalogueId: CATALOGUE, phoneId: PHONE, state: "LIVE" });
    expect(t.calls.filter((c) => c.method === "POST").map((c) => new URL(c.url).pathname.split("/").slice(2).join("/"))).toEqual([
      `${OWNER}/owned_product_catalogs`,
      `${WABA}/product_catalogs`,
      `${PHONE}/whatsapp_commerce_settings`,
    ]);
    const commerce = new URL(t.calls.find((c) => c.url.includes("whatsapp_commerce_settings"))!.url).searchParams;
    expect([commerce.get("is_catalog_visible"), commerce.get("is_cart_enabled")]).toEqual(["true", "true"]);
    const queued = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*) AS n FROM pgboss.job WHERE data->>'type' = 'channels.catalogue-sync' AND data->'payload'->>'connectionId' = ${connectionId}`;
    expect(Number(queued[0].n)).toBe(1);
  });

  it("finds our catalogue by name rather than making a second after a lost answer", async () => {
    const t = meta({ [`/${OWNER}/owned_product_catalogs`]: { status: 200, body: { data: [{ id: CATALOGUE, name: "Bhendi Bazaar · WhatsApp" }] } } });
    await begun(t);
    expect(t.calls.filter((c) => c.url.includes("owned_product_catalogs") && c.method === "POST")).toHaveLength(0);
  });

  it("leaves a catalogue already holding the shop's items to be settled, syncing nothing (Q16)", async () => {
    const t = meta({ [`/${WABA}/product_catalogs`]: { status: 200, body: { data: [{ id: "77" }] } }, "/77?": { status: 200, body: { product_count: 12 } } });
    const catalogue = await service(t);
    expect(await catalogue.begin(connectionId)).toBe("settling");
    expect(t.calls.some((c) => c.url.includes("/items_batch") || c.url.includes("commerce_settings"))).toBe(false);
    expect((await catalogue.sync(connectionId)).kind).toBe("not_ready");
  });

  it("sends every live product with a photo and description, and leaves out the rest with why (spec A1, A5)", async () => {
    const good = await aProduct();
    const aiOnly = await aProduct({ photos: [{ ai: true }] });
    const bare = await aProduct({ description: "  " });
    const noPhoto = await aProduct({ photos: [] });
    const t = meta();
    const catalogue = await begun(t);
    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", sent: 1, refused: 0, leftOut: 3 });
    expect(t.batches()).toHaveLength(1);
    expect(t.batches()[0].map((r) => [r.method, r.data.id])).toEqual([["UPDATE", good]]);
    expect(t.batches()[0][0].data).toMatchObject({ price: "499.00 INR", availability: "in stock", condition: "new" });
    const byId = new Map((await items()).map((i) => [i.productId, i]));
    expect(byId.get(good)?.state).toBe("SENT");
    expect(byId.get(aiOnly)).toMatchObject({ state: "LEFT_OUT", reasonCode: "ai_only" });
    expect(byId.get(bare)).toMatchObject({ state: "LEFT_OUT", reasonCode: "no_description" });
    expect(byId.get(noPhoto)).toMatchObject({ state: "LEFT_OUT", reasonCode: "no_photo" });
  });

  it("sends nothing when nothing changed, and one item when one price changed (D2)", async () => {
    const changed = await aProduct();
    await aProduct();
    const t = meta();
    const catalogue = await begun(t);
    await catalogue.sync(connectionId);
    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", sent: 0 });
    expect(t.batches()).toHaveLength(1);
    const { prisma } = await import("@server/shared/prisma");
    await prisma.product.update({ where: { id: changed }, data: { price: 59_900 } });
    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", sent: 1 });
    expect(t.batches()[1].map((r) => [r.data.id, r.data.price])).toEqual([[changed, "599.00 INR"]]);
  });

  it("records a refused item with Meta's reason cut to 300 characters, keeps the rest live, and resends only the refused (spec A6)", async () => {
    const refused = await aProduct();
    const fine = await aProduct();
    const reason = "x".repeat(400);
    const t = meta({
      "/check_batch_request_status": [
        { status: 200, body: { data: [{ status: "in_progress" }] } },
        { status: 200, body: { data: [{ status: "finished", errors: [{ id: refused, message: reason }] }] } },
        FINISHED,
      ],
    });
    const catalogue = await begun(t);
    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", sent: 1, refused: 1 });
    const byId = new Map((await items()).map((i) => [i.productId, i]));
    expect(byId.get(fine)?.state).toBe("SENT");
    expect(byId.get(refused)).toMatchObject({ state: "REFUSED", metaReason: "x".repeat(300) });
    await catalogue.sync(connectionId);
    expect(t.batches()[1].map((r) => r.data.id)).toEqual([refused]);
  });

  it("takes an archived product off WhatsApp and forgets it once Meta has (spec R3)", async () => {
    const archived = await aProduct();
    const t = meta();
    const catalogue = await begun(t);
    await catalogue.sync(connectionId);
    const { prisma } = await import("@server/shared/prisma");
    await prisma.product.update({ where: { id: archived }, data: { archivedAt: new Date() } });
    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", removed: 1 });
    expect(t.batches()[1]).toEqual([{ method: "DELETE", data: { id: archived } }]);
    expect(await items()).toEqual([]);
  });

  it("takes a sent product off WhatsApp once it loses its description, and counts it left out (spec R1)", async () => {
    const product = await aProduct();
    const t = meta();
    const catalogue = await begun(t);
    await catalogue.sync(connectionId);
    const { prisma } = await import("@server/shared/prisma");
    await prisma.product.update({ where: { id: product }, data: { description: "" } });
    await catalogue.sync(connectionId);
    expect(t.batches()[1]).toEqual([{ method: "DELETE", data: { id: product } }]);
    expect((await items())[0]).toMatchObject({ state: "LEFT_OUT", reasonCode: "no_description" });
  });

  it("a batch Meta ends in error leaves its items Pending and does not block the next sync", async () => {
    const product = await aProduct();
    const t = meta({ "/check_batch_request_status": [{ status: 200, body: { data: [{ status: "error" }] } }, FINISHED] });
    const catalogue = await begun(t);
    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", refused: 0 });
    expect((await items())[0]).toMatchObject({ productId: product, state: "PENDING" });
    await catalogue.sync(connectionId);
    expect((await items())[0].state).toBe("SENT");
  });

  it("a new number on the connection starts its catalogue again, sending every item (Q10)", async () => {
    await aProduct();
    const catalogue = await begun(meta());
    await catalogue.sync(connectionId);
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.update({ where: { id: connectionId }, data: { externalPhoneId: `${PHONE}9` } });
    const t = meta({ [`/${WABA}/product_catalogs`]: { status: 200, body: { data: [{ id: "88" }] } }, "/88?": { status: 200, body: { product_count: 0 } } });
    const again = await service(t);
    expect(await again.begin(connectionId)).toBe("queued");
    expect(await again.sync(connectionId)).toMatchObject({ kind: "synced", sent: 1 });
    expect(t.calls.some((c) => c.url.includes("/88/items_batch"))).toBe(true);
  });

  it("keeps items Pending when Meta refuses the whole call, and sends them with the next sync", async () => {
    const product = await aProduct();
    const { MetaError } = await import("@server/channels/providers/meta/errors");
    const t = meta({ "/items_batch": [{ status: 500, body: { error: { code: 2 } } }, { status: 200, body: { handles: ["h2"] } }] });
    const catalogue = await begun(t);
    await expect(catalogue.sync(connectionId)).rejects.toThrow(MetaError);
    expect((await items())[0]).toMatchObject({ productId: product, state: "PENDING" });
    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", sent: 1 });
    expect((await items())[0].state).toBe("SENT");
  });

  it("a second sync while one runs calls Meta for nothing and asks again a minute later (D4)", async () => {
    await aProduct();
    const t = meta();
    const catalogue = await begun(t);
    const { connectionLaneRepository } = await import("@server/channels/connection-lane.repository");
    expect(await connectionLaneRepository.claim(connectionId, "catalogue", "another-worker", 60)).toBe(true);
    expect((await catalogue.sync(connectionId)).kind).toBe("busy");
    expect(t.batches()).toHaveLength(0);
    await connectionLaneRepository.release(connectionId, "catalogue", "another-worker");
  });

  it("does nothing for a disconnected number, and keeps its catalogue for a reconnect (spec A7, D8)", async () => {
    await aProduct();
    const catalogue = await begun(meta());
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.update({ where: { id: connectionId }, data: { state: "DISCONNECTED", accessToken: null } });
    const t = meta();
    expect((await (await service(t)).sync(connectionId)).kind).toBe("gone");
    expect(t.calls).toHaveLength(0);
    expect(await prisma.whatsAppCatalogue.findUnique({ where: { connectionId } })).not.toBeNull();
    void catalogue;
  });

  it("the daily ask begins a connected number that has no catalogue, once (connect-whatsapp Q31)", async () => {
    const catalogue = await service(meta());
    expect(await catalogue.askMissing([{ id: connectionId, orgId }])).toBe(1);
    await catalogue.begin(connectionId);
    expect(await catalogue.askMissing([{ id: connectionId, orgId }])).toBe(0);
  });

  async function jobs(type: string, key: "orgId" | "connectionId" = "orgId", value = orgId) {
    const { prisma } = await import("@server/shared/prisma");
    const rows = await prisma.$queryRaw<Array<{ ms: number; payload: Record<string, unknown> }>>`
      SELECT (extract(epoch FROM start_after) * 1000)::float8 AS ms, data->'payload' AS payload FROM pgboss.job WHERE data->>'type' = ${type} AND data->'payload'->>${key} = ${value}`;
    return rows.map((row) => ({ ...row, start_after: new Date(row.ms) }));
  }

  it("fifty changes in a window queue one mark, run when the window has closed (spec A2, D3, Q18)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { catalogueDirty, CATALOGUE_DIRTY_WINDOW_SECONDS } = await import("@server/shared/jobs/catalogue-dirty.job");
    const before = Date.now();
    for (let i = 0; i < 50; i++) await catalogueDirty(prisma, [orgId]);
    const queued = await jobs("social.catalogue-dirty");
    // Two only when the loop crossed a window's edge, which is the slot doing its job.
    expect(queued.length).toBeGreaterThanOrEqual(1);
    expect(queued.length).toBeLessThanOrEqual(2);
    expect(queued[0].start_after.getTime()).toBeGreaterThanOrEqual(before + (CATALOGUE_DIRTY_WINDOW_SECONDS - 5) * 1_000);
  });

  it("an archive and a photo change mark the shop's catalogue, and a stock move marks its shop (spec A2, D3)", async () => {
    const product = await aProduct();
    const { productsService } = await import("@server/catalog/admin.product.service");
    await productsService.archiveProduct(product, { orgId, userId: fixtures.userId });
    expect(await jobs("social.catalogue-dirty")).toHaveLength(1);
    const { prisma } = await import("@server/shared/prisma");
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'social.catalogue-dirty' AND data->'payload'->>'orgId' = ${orgId}`;
    const { productService } = await import("@server/catalog/product.service");
    await productService.setImages(product, orgId, [], "append");
    expect(await jobs("social.catalogue-dirty")).toHaveLength(1);
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'social.catalogue-dirty' AND data->'payload'->>'orgId' = ${orgId}`;
    await (await service(meta())).stockMoved([product]);
    expect(await jobs("social.catalogue-dirty")).toHaveLength(1);
  });

  it("an offer's start and end are marked at their times; a past time is not (spec A2, R4)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { catalogueDirtyAt } = await import("@server/shared/jobs/catalogue-dirty.job");
    const now = new Date();
    const starts = new Date(now.getTime() + 3_600_000);
    await catalogueDirtyAt(prisma, orgId, starts, now);
    await catalogueDirtyAt(prisma, orgId, new Date(now.getTime() - 1_000), now);
    const queued = await jobs("social.catalogue-dirty");
    expect(queued.map((j) => j.start_after.getTime())).toEqual([starts.getTime()]);
  });

  it("a bulk price change marks the shop's catalogue (spec A2, D3)", async () => {
    const product = await aProduct();
    const { productBulkService } = await import("@server/catalog/product-bulk.service");
    const result = await productBulkService.setPrice({ kind: "org", orgId, userId: fixtures.userId }, [product], { mode: "set", pricePaise: 59_900 });
    expect(result.updated).toBe(1);
    expect(await jobs("social.catalogue-dirty")).toHaveLength(1);
  });

  it("a shop's offer marks its catalogue now and again when it ends (spec A2, R4)", async () => {
    const product = await aProduct();
    const { adminPromotionService } = await import("@server/promotions/admin.promotion.service");
    const { prisma } = await import("@server/shared/prisma");
    const endsAt = new Date(Date.now() + 48 * 3_600_000);
    const offer = await adminPromotionService.create(
      { label: "Sale", trigger: "AUTOMATIC", valueType: "PERCENT", percent: 10, startsAt: new Date(Date.now() - 60_000), endsAt, isActive: true, showOnStorefront: false, categoryIds: [], productIds: [product] } as never,
      { scope: "ORG", orgId },
    );
    try {
      const times = (await jobs("social.catalogue-dirty")).map((j) => j.start_after.getTime()).sort((a, b) => a - b);
      expect(times).toHaveLength(2);
      expect(times[1]).toBe(endsAt.getTime());
    } finally {
      await prisma.promotionTarget.deleteMany({ where: { promotionId: offer.id } });
      await prisma.promotion.delete({ where: { id: offer.id } });
    }
  });

  it("a mark queues one sync per live catalogue of the shop, none for a shop without one, and every shop's for a platform offer (D3)", async () => {
    const catalogue = await service(meta());
    expect(await catalogue.dirty(orgId)).toBe(0);
    await begun(meta());
    const { prisma } = await import("@server/shared/prisma");
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'channels.catalogue-sync' AND data->'payload'->>'orgId' = ${orgId}`;
    expect(await catalogue.dirty(orgId)).toBe(1);
    expect(await jobs("channels.catalogue-sync")).toHaveLength(1);
    expect(await catalogue.dirty(null)).toBeGreaterThanOrEqual(1);
    expect(await jobs("channels.catalogue-sync")).toHaveLength(2);
    await prisma.channelConnection.update({ where: { id: connectionId }, data: { state: "DISCONNECTED", accessToken: null } });
    expect(await catalogue.dirty(orgId)).toBe(0);
  });

  it("the nightly pass resends every item and deletes what is not one of the shop's live items (spec A4, D5)", async () => {
    const kept = await aProduct();
    const bare = await aProduct({ description: " " });
    const t = meta({ "/products?": { status: 200, body: { data: [{ retailer_id: kept }, { retailer_id: "typed-in-business-app" }, { retailer_id: bare }], paging: {} } } });
    const catalogue = await begun(t);
    await catalogue.sync(connectionId);
    expect(await catalogue.full(connectionId)).toMatchObject({ kind: "synced", sent: 1, removed: 2 });
    const last = t.batches().at(-1)!;
    expect(last.map((r) => [r.method, r.data.id]).sort()).toEqual([["DELETE", bare], ["DELETE", "typed-in-business-app"], ["UPDATE", kept]].sort());
    const byId = new Map((await items()).map((i) => [i.productId, i]));
    expect(byId.get(kept)?.state).toBe("SENT");
    expect(byId.get(bare)).toMatchObject({ state: "LEFT_OUT", reasonCode: "no_description" });
    expect(byId.has("typed-in-business-app")).toBe(false);
    const { prisma } = await import("@server/shared/prisma");
    expect(await prisma.catalogueBatch.findFirst({ where: { connectionId, kind: "FULL" }, select: { itemCount: true } })).toEqual({ itemCount: 3 });
  });

  it("a second nightly job for the same night finds it done and calls Meta for nothing (D5, Q19)", async () => {
    await aProduct();
    const t = meta({ "/products?": { status: 200, body: { data: [], paging: {} } } });
    const catalogue = await begun(t);
    expect((await catalogue.full(connectionId)).kind).toBe("synced");
    const calls = t.calls.length;
    expect(await catalogue.full(connectionId)).toMatchObject({ kind: "synced", sent: 0 });
    expect(t.calls).toHaveLength(calls);
  });

  it("the nightly pass leaves a settling catalogue alone and retries while a sync holds the lane (D5)", async () => {
    const t = meta({ [`/${WABA}/product_catalogs`]: { status: 200, body: { data: [{ id: "77" }] } }, "/77?": { status: 200, body: { product_count: 12 } } });
    const settling = await service(t);
    await settling.begin(connectionId);
    expect((await settling.full(connectionId)).kind).toBe("not_ready");
    expect(t.calls.some((c) => c.url.includes("/products?"))).toBe(false);
    const { prisma } = await import("@server/shared/prisma");
    await prisma.whatsAppCatalogue.delete({ where: { connectionId } });
    const catalogue = await begun(meta());
    const { connectionLaneRepository } = await import("@server/channels/connection-lane.repository");
    await connectionLaneRepository.claim(connectionId, "catalogue", "another-worker", 60);
    await expect(catalogue.full(connectionId)).rejects.toThrow(MetaError);
    await connectionLaneRepository.release(connectionId, "catalogue", "another-worker");
  });

  it("the daily pass queues each live catalogue's nightly pass once, in the night (D5, Q19)", async () => {
    const catalogue = await begun(meta());
    const now = new Date();
    await catalogue.scheduleFull(now);
    await catalogue.scheduleFull(now);
    const queued = await jobs("channels.catalogue-full", "connectionId", connectionId);
    expect(queued).toHaveLength(1);
    const at = queued[0].start_after;
    const minutes = at.getUTCHours() * 60 + at.getUTCMinutes();
    expect(minutes).toBeGreaterThanOrEqual(19 * 60 + 30);
    expect(minutes).toBeLessThan(23 * 60 + 31);
    expect(at.getTime() - now.getTime()).toBeLessThanOrEqual(86_400_000);
  });
});
