/**
 * Done on the WhatsApp Listings page against a real database, Meta stubbed at the transport
 * (whatsapp-catalogue-import unit 2, D4, Q2): one batch replaces the shop's settled items with our
 * products, linked items keep their WhatsApp ids, unsettled items stay, a second Done does nothing,
 * and a refused item is tried again alone.
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const RUN = Date.now();
const WABA = `32${RUN}`;
const PHONE = `42${RUN}`;
const CATALOGUE = `62${RUN}`;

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

describe.skipIf(!isDisposableDb)("WhatsApp catalogue Done hand-over (local db)", () => {
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  let orgId = "";
  let connectionId = "";

  beforeAll(async () => {
    fixtures = await ensureFixtures();
    vi.stubEnv("META_APP_ID", "1000000004");
    vi.stubEnv("META_APP_SECRET", "whatsapp-handover-secret-long");
    const { prisma } = await import("@server/shared/prisma");
    const org = await prisma.org.create({
      data: { code: `WAH${RUN}`, handle: `wa-handover-${RUN}`, name: "Handover Test Shop", email: `wah${RUN}@example.invalid`, profile: { create: {} }, listingDefaults: { create: {} } },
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
  async function aProduct() {
    const { prisma } = await import("@server/shared/prisma");
    const name = `wah-${RUN}-${++n}`;
    const product = await prisma.product.create({
      data: {
        name, slug: name, description: "A real description", price: 49_900, weight: 1,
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

  async function replaceJobs() {
    const { prisma } = await import("@server/shared/prisma");
    const rows = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*) AS n FROM pgboss.job WHERE data->>'type' = 'channels.catalogue-replace' AND data->'payload'->>'connectionId' = ${connectionId}`;
    return Number(rows[0].n);
  }

  async function settleState() {
    const { prisma } = await import("@server/shared/prisma");
    return (await prisma.channelConnection.findUniqueOrThrow({ where: { id: connectionId }, select: { settleState: true } })).settleState;
  }

  /** The number connected with a catalogue holding the shop's items: begin leaves it settling (whatsapp-catalogue Q16). */
  async function settling(t = meta()) {
    const catalogue = await service(t);
    expect(await catalogue.begin(connectionId)).toBe("settling");
    return catalogue;
  }

  it("Done claims the settle once: a second tap queues nothing (spec R7, D4)", async () => {
    const { whatsappSettle } = await import("@server/channels/whatsapp-catalogue/settle-done.service");
    expect(await whatsappSettle.done(orgId)).toEqual({ started: true });
    expect(await whatsappSettle.done(orgId)).toEqual({ started: false });
    expect(await settleState()).toBe("PUSHING");
    expect(await replaceJobs()).toBe(1);
  });

  it("Done asks Social selling first", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { whatsappSettle } = await import("@server/channels/whatsapp-catalogue/settle-done.service");
    await prisma.orgFeature.updateMany({ where: { orgId, feature: "social_selling" }, data: { enabled: false } });
    try {
      const { FeatureLockedError } = await import("@server/shared/domain-error");
      await expect(whatsappSettle.done(orgId)).rejects.toThrow(FeatureLockedError);
      expect(await settleState()).toBe("OPEN");
    } finally {
      await prisma.orgFeature.updateMany({ where: { orgId, feature: "social_selling" }, data: { enabled: true } });
    }
  });

  it("a hand-over that cannot run (the plan lapsed) reopens the settle, so Done can be tapped again", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const catalogue = await settling();
    const { whatsappSettle } = await import("@server/channels/whatsapp-catalogue/settle-done.service");
    await whatsappSettle.done(orgId);
    await prisma.orgFeature.updateMany({ where: { orgId, feature: "social_selling" }, data: { enabled: false } });
    try {
      expect(await catalogue.handOver(connectionId)).toEqual({ kind: "locked" });
      expect(await settleState()).toBe("OPEN");
    } finally {
      await prisma.orgFeature.updateMany({ where: { orgId, feature: "social_selling" }, data: { enabled: true } });
    }
  });

  it("Skip on an unreadable catalogue claims it once and asks Social selling first (spec A6, D6)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { whatsappSettle } = await import("@server/channels/whatsapp-catalogue/settle-done.service");
    // An open settle is Done's, never Skip's.
    expect(await whatsappSettle.skip(orgId)).toEqual({ started: false });
    await prisma.channelConnection.update({ where: { id: connectionId }, data: { settleState: "UNREADABLE" } });
    await prisma.orgFeature.updateMany({ where: { orgId, feature: "social_selling" }, data: { enabled: false } });
    try {
      const { FeatureLockedError } = await import("@server/shared/domain-error");
      await expect(whatsappSettle.skip(orgId)).rejects.toThrow(FeatureLockedError);
    } finally {
      await prisma.orgFeature.updateMany({ where: { orgId, feature: "social_selling" }, data: { enabled: true } });
    }
    expect(await whatsappSettle.skip(orgId)).toEqual({ started: true });
    expect(await whatsappSettle.skip(orgId)).toEqual({ started: false });
    expect(await settleState()).toBe("PUSHING");
    expect(await replaceJobs()).toBe(1);
    // The job knows it came from Skip, so a hand-over that cannot run reopens unreadable.
    const jobs = await prisma.$queryRaw<Array<{ skipped: boolean | null }>>`SELECT (data->'payload'->>'skipped')::boolean AS skipped FROM pgboss.job WHERE data->>'type' = 'channels.catalogue-replace' AND data->'payload'->>'connectionId' = ${connectionId}`;
    expect(jobs).toEqual([{ skipped: true }]);
  });

  it("Skip pushes our products only and ends DONE; one that cannot run goes back to unreadable, not to an empty settle (spec R9, D6)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const ours = await aProduct();
    await prisma.channelConnection.update({ where: { id: connectionId }, data: { settleState: "UNREADABLE" } });
    const t = meta();
    const catalogue = await settling(t);
    const { whatsappSettle } = await import("@server/channels/whatsapp-catalogue/settle-done.service");

    await whatsappSettle.skip(orgId);
    await prisma.orgFeature.updateMany({ where: { orgId, feature: "social_selling" }, data: { enabled: false } });
    try {
      expect(await catalogue.handOver(connectionId, new Date(), true)).toEqual({ kind: "locked" });
      expect(await settleState()).toBe("UNREADABLE");
    } finally {
      await prisma.orgFeature.updateMany({ where: { orgId, feature: "social_selling" }, data: { enabled: true } });
    }

    await whatsappSettle.skip(orgId);
    expect(await catalogue.handOver(connectionId, new Date(), true)).toMatchObject({ kind: "synced" });
    expect(t.batches()).toHaveLength(1);
    expect(t.batches()[0].map((r) => [r.method, r.data.id])).toEqual([["UPDATE", ours]]);
    expect(await prisma.whatsAppCatalogue.findUnique({ where: { connectionId }, select: { state: true } })).toEqual({ state: "LIVE" });
    expect(await settleState()).toBe("DONE");
  });

  it("one batch: matched items under their own WhatsApp ids as our products, left-off items deleted, unsettled ones untouched (spec A2, A4, A5)", async () => {
    const matched = await aProduct();
    const ours = await aProduct();
    await anItem("WA-1", { productId: matched });
    await anItem("WA-2", { leftOff: true });
    await anItem("WA-3");
    // Deleted in the WhatsApp app while settling: Done acts on what is there (spec hazard).
    await anItem("WA-4", { leftOff: true, gone: true });
    const t = meta();
    const catalogue = await settling(t);
    expect(t.batches()).toHaveLength(0);
    const { whatsappSettle } = await import("@server/channels/whatsapp-catalogue/settle-done.service");
    await whatsappSettle.done(orgId);

    expect(await catalogue.handOver(connectionId)).toMatchObject({ kind: "synced", refused: 0 });
    expect(t.batches()).toHaveLength(1);
    const sent = t.batches()[0].map((r) => [r.method, r.data.id]).sort();
    expect(sent).toEqual([["DELETE", "WA-2"], ["UPDATE", "WA-1"], ["UPDATE", ours]].sort());
    const { prisma } = await import("@server/shared/prisma");
    const name = (await prisma.product.findUniqueOrThrow({ where: { id: matched }, select: { name: true } })).name;
    expect(t.batches()[0].find((r) => r.data.id === "WA-1")?.data).toMatchObject({ title: name });
    expect(t.calls.some((c) => c.url.includes("whatsapp_commerce_settings"))).toBe(true);
    expect(await prisma.catalogueBatch.findMany({ where: { connectionId }, select: { kind: true } })).toEqual([{ kind: "REPLACE" }]);
    expect(await prisma.whatsAppCatalogue.findUnique({ where: { connectionId }, select: { state: true } })).toEqual({ state: "LIVE" });
    expect(await settleState()).toBe("DONE");

    // The next sync keeps the matched item under its WhatsApp id and sends nothing unchanged.
    expect(await catalogue.sync(connectionId)).toMatchObject({ kind: "synced", sent: 0, removed: 0 });
    expect(t.batches()).toHaveLength(1);
  });

  it("a refused item is tried again alone, and a sync is asked for in a few minutes (ux Done sheet 'Retryable error')", async () => {
    const matched = await aProduct();
    const ours = await aProduct();
    await anItem("WA-1", { productId: matched });
    const t = meta({
      "/check_batch_request_status": [{ status: 200, body: { data: [{ status: "finished", errors: [{ id: "WA-1", message: "Image too small" }] }] } }, FINISHED],
    });
    const catalogue = await settling(t);
    const { whatsappSettle } = await import("@server/channels/whatsapp-catalogue/settle-done.service");
    await whatsappSettle.done(orgId);
    expect(await catalogue.handOver(connectionId)).toMatchObject({ kind: "synced", refused: 1 });
    const { prisma } = await import("@server/shared/prisma");
    const queued = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*) AS n FROM pgboss.job WHERE data->>'type' = 'channels.catalogue-sync' AND data->'payload'->>'connectionId' = ${connectionId}`;
    expect(Number(queued[0].n)).toBe(1);

    await catalogue.sync(connectionId);
    expect(t.batches()).toHaveLength(2);
    expect(t.batches()[1].map((r) => [r.method, r.data.id])).toEqual([["UPDATE", "WA-1"]]);
    expect(t.batches()[0].map((r) => r.data.id)).toContain(ours);
  });

  it("a retried hand-over does not record the settled items twice, and a Done before begin waits for it", async () => {
    const matched = await aProduct();
    await anItem("WA-1", { productId: matched });
    const t = meta();
    const early = await service(t);
    const { MetaError } = await import("@server/channels/providers/meta/errors");
    await expect(early.handOver(connectionId)).rejects.toThrow(MetaError);
    expect(t.batches()).toHaveLength(0);
    const catalogue = await settling(t);
    await catalogue.handOver(connectionId);
    await catalogue.handOver(connectionId);
    const { prisma } = await import("@server/shared/prisma");
    expect(await prisma.catalogueItem.findMany({ where: { connectionId }, select: { retailerId: true, state: true } })).toEqual([{ retailerId: "WA-1", state: "SENT" }]);
  });

  it("a hand-over still failing on the queue's last try reopens the settle, Done's to OPEN and Skip's to unreadable (import Q14)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { MetaError } = await import("@server/channels/providers/meta/errors");
    const { whatsappSettle } = await import("@server/channels/whatsapp-catalogue/settle-done.service");
    // Begin never ran: every try throws "not begun".
    const catalogue = await service(meta());
    await whatsappSettle.done(orgId);
    await expect(catalogue.handOver(connectionId, new Date(), false, false)).rejects.toThrow(MetaError);
    expect(await settleState()).toBe("PUSHING");
    await expect(catalogue.handOver(connectionId, new Date(), false, true)).rejects.toThrow(MetaError);
    expect(await settleState()).toBe("OPEN");

    // Skip's last try: the lane is held, so even Skip's own keeping of the catalogue cannot run.
    await prisma.channelConnection.update({ where: { id: connectionId }, data: { settleState: "UNREADABLE" } });
    await whatsappSettle.skip(orgId);
    await prisma.connectionLane.create({ data: { connectionId, lane: "catalogue", holder: "someone-else", leaseUntil: new Date(Date.now() + 60_000) } });
    try {
      await expect(catalogue.handOver(connectionId, new Date(), true, true)).rejects.toThrow(MetaError);
      expect(await settleState()).toBe("UNREADABLE");
    } finally {
      await prisma.connectionLane.deleteMany({ where: { connectionId } });
    }
  });

  it("Skip goes through when Meta refused begin's own count read: the attached catalogue is kept live and our products sent (import Q15)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const ours = await aProduct();
    await prisma.channelConnection.update({ where: { id: connectionId }, data: { settleState: "UNREADABLE" } });
    const t = meta({ [`/${CATALOGUE}?`]: { status: 403, body: { error: { code: 10, message: "no permission" } } } });
    const catalogue = await service(t);
    expect(await catalogue.begin(connectionId)).toBe("failed");
    expect(await prisma.whatsAppCatalogue.findUnique({ where: { connectionId } })).toBeNull();

    const { whatsappSettle } = await import("@server/channels/whatsapp-catalogue/settle-done.service");
    await whatsappSettle.skip(orgId);
    expect(await catalogue.handOver(connectionId, new Date(), true)).toMatchObject({ kind: "synced" });
    expect(await prisma.whatsAppCatalogue.findUnique({ where: { connectionId }, select: { catalogueId: true, state: true } })).toEqual({ catalogueId: CATALOGUE, state: "LIVE" });
    expect(t.batches().map((b) => b.map((r) => [r.method, r.data.id]))).toEqual([[["UPDATE", ours]]]);
    expect(t.calls.some((c) => c.url.includes("whatsapp_commerce_settings"))).toBe(true);
    expect(await settleState()).toBe("DONE");
  });

  it("the nightly pass spares items still to settle and takes off one settled after Done (import Q16, ux 'Refused')", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const matched = await aProduct();
    const ours = await aProduct();
    await anItem("WA-1", { productId: matched });
    await anItem("WA-3");
    await anItem("WA-5");
    const t = meta({ [`/${CATALOGUE}/products`]: { status: 200, body: { data: [{ retailer_id: "WA-1" }, { retailer_id: ours }, { retailer_id: "WA-3" }, { retailer_id: "WA-5" }, { retailer_id: "STRAY" }] } } });
    const catalogue = await settling(t);
    const { whatsappSettle } = await import("@server/channels/whatsapp-catalogue/settle-done.service");
    await whatsappSettle.done(orgId);
    expect(await catalogue.handOver(connectionId)).toMatchObject({ kind: "synced" });
    // Settled after Done: left off here, so its WhatsApp original goes.
    await prisma.channelListing.updateMany({ where: { connectionId, sku: "WA-5" }, data: { leftOffAt: new Date(), leftOffById: fixtures.userId } });

    expect(await catalogue.full(connectionId)).toMatchObject({ kind: "synced" });
    const deleted = t.batches().at(-1)!.filter((r) => r.method === "DELETE").map((r) => r.data.id).sort();
    expect(deleted).toEqual(["STRAY", "WA-5"]);
  });
});
