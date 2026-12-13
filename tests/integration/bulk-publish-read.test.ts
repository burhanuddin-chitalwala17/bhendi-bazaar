/**
 * The bulk page's counts and fix groups against a real schema (bulk-publish D1, D4): Flipkart's shipped
 * map asks a colour and a material of a travel pouch, so a missing material is a fact group readiness-fix's page answers.
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { isDisposableDb, ensureFixtures, setAnswers } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("bulk publish read model (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let bulk: typeof import("@server/channels/bulk-publish.service").bulkPublishService;
  let fix: typeof import("@server/listing/readiness-fix.service").readinessFixService;
  let orgId: string;
  let categoryId: string;
  const stamp = Date.now();
  const made: Record<string, string> = {};
  let hadFlipkart = false;

  const product = async (s: string, opts: { description?: string; photo?: { width: number | null; height: number | null } | null; material?: boolean; archived?: boolean } = {}) => {
    const { id } = await prisma.product.create({
      data: {
        name: `Pouch ${s}`, slug: `bp-${stamp}-${s}`, description: opts.description ?? "Zip pouch.", price: 50_000, categoryId, thumbnail: "/brand/bhendi-bazaar.png",
        orgId, productType: "travel-pouch", archivedAt: opts.archived ? new Date() : null,
      },
      select: { id: true },
    });
    if (opts.photo !== null) {
      const size = opts.photo ?? { width: 1200, height: 1200 };
      const asset = await prisma.mediaAsset.create({ data: { orgId, kind: "IMAGE", ref: `https://media.test/bp-${stamp}-${s}`, source: "UPLOAD", state: "READY", ...size }, select: { id: true } });
      await prisma.productMedia.create({ data: { productId: id, kind: "IMAGE", ref: `https://media.test/bp-${stamp}-${s}`, assetId: asset.id, position: 0, isThumbnail: true } });
    }
    const facts: Record<string, unknown> = { colour: { value: colour, origin: "product" } };
    if (opts.material) facts.material = { value: material, origin: "product" };
    await setAnswers(id, { facts });
    return id;
  };
  const groupOf = (overview: Awaited<ReturnType<typeof bulk.overview>>, id: string) =>
    (overview?.groups ?? []).filter((g) => g.productIds.includes(id)).map((g) => g.key);

  let colour: string;
  let material: string;
  const cleanup = async () => {
    await prisma.channelListing.deleteMany({ where: { orgId, sku: { startsWith: `BP-${stamp}` } } });
    await prisma.platformListing.deleteMany({ where: { orgId, product: { slug: { startsWith: `bp-${stamp}` } } } });
    await prisma.product.deleteMany({ where: { orgId, slug: { startsWith: `bp-${stamp}` } } });
    await prisma.mediaAsset.deleteMany({ where: { orgId, ref: { startsWith: `https://media.test/bp-${stamp}` } } });
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ bulkPublishService: bulk } = await import("@server/channels/bulk-publish.service"));
    ({ readinessFixService: fix } = await import("@server/listing/readiness-fix.service"));
    ({ orgId, categoryId } = await ensureFixtures());
    hadFlipkart = !!(await prisma.orgChannel.findUnique({ where: { orgId_channel: { orgId, channel: "flipkart" } } }));
    await prisma.orgChannel.upsert({ where: { orgId_channel: { orgId, channel: "flipkart" } }, create: { orgId, channel: "flipkart", enabled: true }, update: { enabled: true } });
    for (const channel of ["flipkart", "whatsapp"] as const) {
      const had = await prisma.channelConnection.findUnique({ where: { orgId_channel: { orgId, channel } }, select: { id: true } });
      if (had) throw new Error(`fixture org already holds a ${channel} connection; this test makes its own`);
      made[channel] = (await prisma.channelConnection.create({ data: { orgId, channel, state: "CONNECTED", externalAccountId: `${channel}-bp-${stamp}`, ...(channel === "whatsapp" ? { accessToken: "sealed-test" } : { refreshToken: "sealed-test" }) }, select: { id: true } })).id;
    }
    // An answer Flipkart has a word for, so the only gap left is the one each test makes.
    const mapped = async (list: string) => {
      const keys = new Set((await fix.optionsFor(orgId, list)).map((o) => o.key));
      const rows = await prisma.channelValueMap.findMany({ where: { channel: "flipkart", list }, select: { valueKey: true } });
      return rows.map((r) => r.valueKey).find((k) => keys.has(k))!;
    };
    [colour, material] = [await mapped("colour"), await mapped("material")];
  });
  beforeEach(cleanup);
  afterAll(async () => {
    await cleanup();
    await prisma.catalogueItem.deleteMany({ where: { connectionId: made.whatsapp } });
    await prisma.channelConnection.deleteMany({ where: { id: { in: Object.values(made) } } });
    if (!hadFlipkart) await prisma.orgChannel.deleteMany({ where: { orgId, channel: "flipkart" } });
  });

  it("counts a marketplace's products as there, ready, needing a fix and left out (spec A1)", async () => {
    const before = await bulk.overview(orgId, "flipkart");
    const ready = await product("READY", { material: true });
    const there = await product("THERE", { material: true, description: "" });
    await prisma.channelListing.create({ data: { connectionId: made.flipkart!, orgId, channel: "flipkart", sku: `BP-${stamp}-T`, skuKey: `bp-${stamp}-t`, productId: there, linkSource: "SKU", linkedAt: new Date(), lastSeenAt: new Date() } });
    // Gone at the last read: not there any more, so it is ready again.
    const gone = await product("GONE", { material: true });
    await prisma.channelListing.create({ data: { connectionId: made.flipkart!, orgId, channel: "flipkart", sku: `BP-${stamp}-G`, skuKey: `bp-${stamp}-g`, productId: gone, linkSource: "SKU", linkedAt: new Date(), lastSeenAt: new Date(), goneAt: new Date() } });
    // A photo we never measured is the marketplace's to judge, never counted too small.
    const unmeasured = await product("UNMEASURED", { material: true, photo: { width: null, height: null } });
    // Sent by us and not yet read back into the mirror: already there (R6).
    const sent = await product("SENT", { material: true });
    await prisma.platformListing.create({ data: { orgId, channel: "flipkart", connectionId: made.flipkart!, productId: sent, sentAt: new Date(), publishState: "sent" } });
    const off = await product("OFF", { archived: true });
    const nophoto = await product("NOPHOTO", { material: true, photo: null });
    const small = await product("SMALL", { material: true, photo: { width: 600, height: 400 } });
    const nodesc = await product("NODESC", { material: true, description: "  " });
    const nomaterial = await product("NOMATERIAL");

    const after = await bulk.overview(orgId, "flipkart");
    expect(after).toMatchObject({ source: "flipkart", connected: true });
    const delta = (k: "there" | "ready" | "needsFix" | "leftOut") => after!.counts[k] - before!.counts[k];
    expect([delta("there"), delta("ready"), delta("needsFix"), delta("leftOut")]).toEqual([2, 3, 4, 1]);
    expect(groupOf(after, nophoto)).toEqual(["no_photo"]);
    expect(groupOf(after, small)).toEqual(["photo_too_small"]);
    expect(groupOf(after, nodesc)).toEqual(["no_description"]);
    expect(groupOf(after, nomaterial)).toEqual(["missing_fact:material"]);
    for (const id of [ready, there, sent, off, gone, unmeasured]) expect(groupOf(after, id)).toEqual([]);
  });

  it("fixing a fact group on readiness-fix's page moves its products to ready (spec A2)", async () => {
    const ids = [await product("M1"), await product("M2"), await product("M3")];
    const before = await bulk.overview(orgId, "flipkart");
    const group = before!.groups.find((g) => g.key === "missing_fact:material")!;
    expect(group).toMatchObject({ fact: "material" });
    expect(ids.every((id) => group.productIds.includes(id))).toBe(true);

    await fix.answer(orgId, group.fact!, material, ids);

    const after = await bulk.overview(orgId, "flipkart");
    expect(after!.counts.ready - before!.counts.ready).toBe(3);
    expect(after!.counts.needsFix - before!.counts.needsFix).toBe(-3);
    for (const id of ids) expect(groupOf(after, id)).toEqual([]);
  });

  it("groups what WhatsApp's catalogue left out by why, counting every product of the shop (spec A5)", async () => {
    const connectionId = made.whatsapp!;
    const before = await bulk.overview(orgId, "whatsapp");
    const [a, b, c, d, e, f] = [await product("WA"), await product("WB"), await product("WC"), await product("WD", { archived: true }), await product("WE"), await product("WF")];
    await prisma.catalogueItem.createMany({ data: [
      { productId: a, state: "LEFT_OUT", reasonCode: "no_photo" },
      { productId: b, state: "LEFT_OUT", reasonCode: "no_photo" },
      { productId: c, state: "PENDING", op: "DELETE", reasonCode: "no_description" },
      { productId: e, state: "SENT" },
    ].map((r) => ({ ...r, connectionId, retailerId: r.productId })) });
    const after = await bulk.overview(orgId, "whatsapp");
    const delta = (k: "there" | "ready" | "needsFix" | "leftOut") => after!.counts[k] - before!.counts[k];
    // f has no row yet: the sync adds it by itself, so it is ready.
    expect([delta("there"), delta("ready"), delta("needsFix"), delta("leftOut")]).toEqual([1, 1, 3, 1]);
    expect([groupOf(after, a), groupOf(after, b), groupOf(after, c), groupOf(after, d), groupOf(after, f)]).toEqual([["no_photo"], ["no_photo"], ["no_description"], [], []]);
    await prisma.catalogueItem.deleteMany({ where: { connectionId } });
  });

  it("answers nothing for a channel the shop never connected", async () => {
    expect(await bulk.overview(orgId, "amazon")).toBeNull();
  });
});
