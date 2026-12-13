/**
 * An item settled after Done (import Q17, superseding Q16): its WhatsApp original is taken off by the next
 * sync, not the nightly pass; the product stays, a second sync deletes nothing, an item unsettled again is
 * spared, and nothing is sent while Social selling has lapsed or the number is gone. An item a read links by
 * its exact id goes the same way (Q18); as does one linked back; one a read found gone is never asked to delete again (Q19).
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const RUN = Date.now();
const WABA = `33${RUN}`;
const PHONE = `43${RUN}`;
const CATALOGUE = `63${RUN}`;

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
  const batches = () =>
    calls
      .filter((c) => c.url.includes("/items_batch"))
      .map((c) => (JSON.parse(c.body ?? "{}") as { requests: Array<{ method: string; data: Record<string, unknown> }> }).requests);
  return { fn, calls, batches };
}

const meta = (overrides: Record<string, Answer | Answer[]> = {}) =>
  transport({
    [`/${WABA}/product_catalogs`]: { status: 200, body: { data: [{ id: CATALOGUE }] } },
    [`/${CATALOGUE}?`]: { status: 200, body: { product_count: 3 } },
    "/whatsapp_commerce_settings": OK,
    "/items_batch": { status: 200, body: { handles: ["h1"] } },
    "/check_batch_request_status": FINISHED,
    ...overrides,
  });

describe.skipIf(!isDisposableDb)("WhatsApp originals taken off after Done (local db)", () => {
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  let orgId = "";
  let connectionId = "";

  beforeAll(async () => {
    fixtures = await ensureFixtures();
    vi.stubEnv("META_APP_ID", "1000000004");
    vi.stubEnv("META_APP_SECRET", "whatsapp-originals-secret-long");
    const { prisma } = await import("@server/shared/prisma");
    const org = await prisma.org.create({
      data: { code: `WAO${RUN}`, handle: `wa-originals-${RUN}`, name: "Originals Test Shop", email: `wao${RUN}@example.invalid`, profile: { create: {} }, listingDefaults: { create: {} } },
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
          accessToken: encryptSecret("EAAGbusiness-token-value"), connectedById: fixtures.userId, connectedAt: new Date(), settleState: "OPEN",
        },
        select: { id: true },
      })
    ).id;
  });

  afterEach(async () => {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelListing.deleteMany({ where: { orgId } });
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
  async function aProduct(sku?: string) {
    const { prisma } = await import("@server/shared/prisma");
    const name = `wao-${RUN}-${++n}`;
    const product = await prisma.product.create({
      data: {
        name, slug: name, sku, description: "A real description", price: 49_900, weight: 1,
        thumbnail: "https://cdn.example.invalid/x.jpg", categoryId: fixtures.categoryId, orgId,
        stockLocations: { create: { orgAddressId: fixtures.orgAddressId, quantity: 5 } },
        media: { create: { kind: "IMAGE", ref: `https://cdn.example.invalid/${name}.jpg`, position: 0 } },
      },
      select: { id: true },
    });
    return product.id;
  }

  async function anItem(sku: string, settle: { productId?: string; leftOff?: boolean; gone?: boolean } = {}) {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelListing.create({
      data: {
        connectionId, orgId, channel: "whatsapp", sku, skuKey: sku.toLowerCase(), title: `Item ${sku}`,
        productId: settle.productId ?? null, linkedAt: settle.productId ? new Date() : null, linkSource: settle.productId ? "OWNER" : null,
        leftOffAt: settle.leftOff ? new Date() : null, leftOffById: settle.leftOff ? fixtures.userId : null, lastSeenAt: new Date(), goneAt: settle.gone ? new Date() : null,
      },
    });
  }

  /** Done handed over with WA-1 matched and the given unsettled items left on WhatsApp ("Done anyway"). */
  async function afterDone(unsettled: string[]) {
    const matched = await aProduct();
    await anItem("WA-1", { productId: matched });
    for (const sku of unsettled) await anItem(sku);
    const t = meta();
    const catalogue = await service(t);
    expect(await catalogue.begin(connectionId)).toBe("settling");
    const { whatsappSettle } = await import("@server/channels/whatsapp-catalogue/settle-done.service");
    await whatsappSettle.done(orgId);
    expect(await catalogue.handOver(connectionId)).toMatchObject({ kind: "synced" });
    return { t, catalogue, matched };
  }

  const listingId = async (sku: string) => {
    const { prisma } = await import("@server/shared/prisma");
    return (await prisma.channelListing.findFirstOrThrow({ where: { connectionId, sku }, select: { id: true } })).id;
  };

  async function dirtyJobs() {
    const { prisma } = await import("@server/shared/prisma");
    const rows = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*) AS n FROM pgboss.job WHERE data->>'type' = 'social.catalogue-dirty' AND data->'payload'->>'orgId' = ${orgId}`;
    return Number(rows[0].n);
  }

  const lastBatch = (t: ReturnType<typeof transport>) => t.batches().at(-1)!.map((r) => [r.method, r.data.id]);

  it("left off after Done: the next sync takes the original off, once, and asks for that sync", async () => {
    const { t, catalogue } = await afterDone(["WA-5"]);
    const batches = t.batches().length;
    const { channelImportService } = await import("@server/channels/channel-import.service");
    await channelImportService.leaveOff(orgId, fixtures.userId, await listingId("WA-5"));
    expect(await dirtyJobs()).toBe(1);

    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", removed: 1 });
    expect(t.batches()).toHaveLength(batches + 1);
    expect(lastBatch(t)).toEqual([["DELETE", "WA-5"]]);
    const { prisma } = await import("@server/shared/prisma");
    expect(await prisma.catalogueBatch.findFirst({ where: { connectionId }, orderBy: { createdAt: "desc" }, select: { kind: true } })).toEqual({ kind: "SYNC" });

    // A retry, or the nightly pass, finds nothing more of ours to delete.
    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", removed: 0 });
    expect(t.batches()).toHaveLength(batches + 1);
  });

  it("matched after Done: the original goes and the product stays on WhatsApp under our id", async () => {
    const { t, catalogue } = await afterDone(["WA-6"]);
    const target = await aProduct();
    const { channelSettleService } = await import("@server/channels/channel-settle.service");
    await channelSettleService.settle(orgId, fixtures.userId, { listingIds: [await listingId("WA-6")], productId: target, stock: [] });
    expect(await dirtyJobs()).toBe(1);

    await catalogue.sync(connectionId);
    const sent = lastBatch(t);
    expect(sent).toContainEqual(["DELETE", "WA-6"]);
    expect(sent.filter(([method]) => method === "DELETE")).toEqual([["DELETE", "WA-6"]]);
    const { prisma } = await import("@server/shared/prisma");
    expect(await prisma.catalogueItem.findUnique({ where: { connectionId_productId: { connectionId, productId: target } }, select: { retailerId: true, state: true } })).toEqual({ retailerId: target, state: "SENT" });
  });

  it("brought back before the sync ran: still to settle, so it stays on WhatsApp", async () => {
    const { t, catalogue } = await afterDone(["WA-7"]);
    const batches = t.batches().length;
    const { channelImportService } = await import("@server/channels/channel-import.service");
    const id = await listingId("WA-7");
    await channelImportService.leaveOff(orgId, fixtures.userId, id);
    await channelImportService.bringBack(orgId, id);
    const { prisma } = await import("@server/shared/prisma");
    expect(await prisma.catalogueItem.count({ where: { connectionId, productId: `listing:${id}` } })).toBe(0);
    // A record that outlived it (the sync read it first) is spared by the sync too, and forgotten.
    await prisma.catalogueItem.create({ data: { connectionId, productId: `listing:${id}`, retailerId: "WA-7", state: "SENT" } });
    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", removed: 0 });
    expect(t.batches()).toHaveLength(batches);
    expect(await prisma.catalogueItem.count({ where: { connectionId, productId: `listing:${id}` } })).toBe(0);
  });

  it("left off while still settling: Done's own batch takes it, nothing is recorded early", async () => {
    await anItem("WA-8");
    const catalogue = await service(meta());
    expect(await catalogue.begin(connectionId)).toBe("settling");
    const { channelImportService } = await import("@server/channels/channel-import.service");
    await channelImportService.leaveOff(orgId, fixtures.userId, await listingId("WA-8"));
    const { prisma } = await import("@server/shared/prisma");
    expect(await prisma.catalogueItem.count({ where: { connectionId } })).toBe(0);
    expect(await dirtyJobs()).toBe(0);
  });

  it("never deletes an id one of our products holds: WA-1, matched at Done, relinked elsewhere stays", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { t, catalogue } = await afterDone([]);
    const batches = t.batches().length;
    const id = await listingId("WA-1");
    await prisma.channelListing.update({ where: { id }, data: { productId: null, linkedAt: null, linkSource: null } });
    const other = await aProduct();
    const { channelSettleService } = await import("@server/channels/channel-settle.service");
    await channelSettleService.settle(orgId, fixtures.userId, { listingIds: [id], productId: other, stock: [] });
    expect(await prisma.catalogueItem.count({ where: { connectionId, productId: `listing:${id}` } })).toBe(0);

    // Even a stale record of it (a retry, an older row) is forgotten, never sent as a delete.
    await prisma.catalogueItem.create({ data: { connectionId, productId: `listing:${id}`, retailerId: "WA-1", state: "SENT" } });
    await catalogue.sync(connectionId);
    expect(t.batches().slice(batches).flat().filter((r) => r.method === "DELETE")).toEqual([]);
    expect(await prisma.catalogueItem.count({ where: { connectionId, productId: `listing:${id}` } })).toBe(0);
  });

  it("nothing is deleted while Social selling has lapsed or the number is gone", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { t, catalogue } = await afterDone(["WA-9"]);
    const batches = t.batches().length;
    const { channelImportService } = await import("@server/channels/channel-import.service");
    await channelImportService.leaveOff(orgId, fixtures.userId, await listingId("WA-9"));
    await prisma.orgFeature.updateMany({ where: { orgId, feature: "social_selling" }, data: { enabled: false } });
    try {
      expect(await catalogue.sync(connectionId)).toEqual({ kind: "locked" });
    } finally {
      await prisma.orgFeature.updateMany({ where: { orgId, feature: "social_selling" }, data: { enabled: true } });
    }
    await prisma.channelConnection.update({ where: { id: connectionId }, data: { state: "NEEDS_RECONNECT" } });
    expect(await catalogue.sync(connectionId)).toEqual({ kind: "gone" });
    expect(t.batches()).toHaveLength(batches);
  });

  it("left off once a read found it gone: nothing is recorded, nothing asked of Meta (Q17)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { t, catalogue } = await afterDone(["WA-10"]);
    const batches = t.batches().length;
    const id = await listingId("WA-10");
    await prisma.channelListing.update({ where: { id }, data: { goneAt: new Date() } });
    const { channelImportService } = await import("@server/channels/channel-import.service");
    await channelImportService.leaveOff(orgId, fixtures.userId, id);
    expect(await prisma.catalogueItem.count({ where: { connectionId, productId: `listing:${id}` } })).toBe(0);
    expect(await dirtyJobs()).toBe(0);
    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", removed: 0 });
    expect(t.batches()).toHaveLength(batches);
  });

  it("brought back while a batch carries its delete: the record stays for that batch's answer (Q17)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    await afterDone(["WA-11"]);
    const id = await listingId("WA-11");
    const { channelImportService } = await import("@server/channels/channel-import.service");
    await channelImportService.leaveOff(orgId, fixtures.userId, id);
    const { CATALOGUE_BATCH_KIND, CATALOGUE_BATCH_STATE, CATALOGUE_ITEM_STATE, CATALOGUE_OP } = await import("@server/channels/whatsapp-catalogue/catalogue.repository");
    const batch = await prisma.catalogueBatch.create({ data: { connectionId, kind: CATALOGUE_BATCH_KIND.SYNC, state: CATALOGUE_BATCH_STATE.POLLING, itemCount: 1 }, select: { id: true } });
    await prisma.catalogueItem.update({
      where: { connectionId_productId: { connectionId, productId: `listing:${id}` } },
      data: { batchId: batch.id, op: CATALOGUE_OP.DELETE, state: CATALOGUE_ITEM_STATE.PENDING },
    });
    await channelImportService.bringBack(orgId, id);
    expect(await prisma.catalogueItem.findUnique({ where: { connectionId_productId: { connectionId, productId: `listing:${id}` } }, select: { batchId: true } })).toEqual({ batchId: batch.id });
  });

  it("linked by a read after Done (its id is one of our SKUs): the next sync takes the original off (Q18)", async () => {
    const { t, catalogue } = await afterDone(["WA-12"]);
    const batches = t.batches().length;
    const target = await aProduct(`WA-SKU-${RUN}`);
    const { prisma } = await import("@server/shared/prisma");
    await anItem(`WA-SKU-${RUN}`);
    const items = ["WA-1", "WA-12", `WA-SKU-${RUN}`].map((sku, i) => ({ id: `8${RUN}${i}`, retailer_id: sku, name: `Item ${sku}`, price: "₹499.00" }));
    vi.stubGlobal("fetch", async (url: string) => {
      const body = url.includes("/product_catalogs") ? { data: [{ id: CATALOGUE }] } : url.includes(`/${CATALOGUE}/products`) ? { data: items } : null;
      if (!body) throw new Error(`unexpected call ${url}`);
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    });
    try {
      const { channelImportService } = await import("@server/channels/channel-import.service");
      expect(await channelImportService.runRead(connectionId)).toMatchObject({ claimed: true, linked: 1 });
    } finally {
      vi.unstubAllGlobals();
    }
    const id = await listingId(`WA-SKU-${RUN}`);
    expect(await prisma.channelListing.findUniqueOrThrow({ where: { id }, select: { productId: true } })).toEqual({ productId: target });
    expect(await dirtyJobs()).toBe(1);

    await catalogue.sync(connectionId);
    expect(t.batches().slice(batches).flat().filter((r) => r.method === "DELETE").map((r) => r.data.id)).toEqual([`WA-SKU-${RUN}`]);
    expect(await prisma.catalogueItem.findUnique({ where: { connectionId_productId: { connectionId, productId: target } }, select: { retailerId: true, state: true } })).toEqual({ retailerId: target, state: "SENT" });
  });

  it("linked back after an unlink: recorded again, so the next sync takes the original off (Q18)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.orgFeature.upsert({ where: { orgId_feature: { orgId, feature: "channels" } }, create: { orgId, feature: "channels", enabled: true }, update: { enabled: true } });
    try {
      await afterDone([]);
      const target = await aProduct(`WA-BACK-${RUN}`);
      await anItem(`WA-BACK-${RUN}`);
      const id = await listingId(`WA-BACK-${RUN}`);
      await prisma.channelListing.update({ where: { id }, data: { unlinkedAt: new Date(), unlinkedById: fixtures.userId } });
      const { channelImportService } = await import("@server/channels/channel-import.service");
      await channelImportService.linkBack(orgId, id);
      expect(await prisma.channelListing.findUniqueOrThrow({ where: { id }, select: { productId: true } })).toEqual({ productId: target });
      expect(await prisma.catalogueItem.findUnique({ where: { connectionId_productId: { connectionId, productId: `listing:${id}` } }, select: { retailerId: true } })).toEqual({ retailerId: `WA-BACK-${RUN}` });
      expect(await dirtyJobs()).toBe(1);
    } finally {
      await prisma.orgFeature.deleteMany({ where: { orgId, feature: "channels" } });
    }
  });

  it("an original a read found gone after it was recorded is forgotten, not deleted again (Q19)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { t, catalogue } = await afterDone(["WA-13"]);
    const batches = t.batches().length;
    const id = await listingId("WA-13");
    const { channelImportService } = await import("@server/channels/channel-import.service");
    await channelImportService.leaveOff(orgId, fixtures.userId, id);
    expect(await prisma.catalogueItem.count({ where: { connectionId, productId: `listing:${id}` } })).toBe(1);
    // The shop deleted it in the Business app; a read finished before the sync ran.
    await prisma.channelListing.update({ where: { id }, data: { goneAt: new Date() } });
    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", removed: 0 });
    expect(t.batches()).toHaveLength(batches);
    expect(await prisma.catalogueItem.count({ where: { connectionId, productId: `listing:${id}` } })).toBe(0);
  });
});
