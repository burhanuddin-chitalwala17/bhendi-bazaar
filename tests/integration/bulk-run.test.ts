/**
 * A bulk run against a real schema (bulk-publish D2, D3): pages suggested by barcode, the grouped review ticked,
 * then each ticked product handed to marketplace-publish's own claim. The marketplace is a fake; under test is what
 * the run claims, what it leaves, and that nothing is sent twice.
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { isDisposableDb, ensureFixtures } from "../helpers/test-db";

const fake = vi.hoisted(() => ({ searched: [] as string[], busy: false }));

vi.mock("@server/channels/providers", async () => {
  const { AMAZON_LISTING_RULES, amazonTheirsFromRead } = await import("@server/channels/providers/amazon/amazon.publish");
  const { FLIPKART_LISTING_RULES, flipkartTheirsFromRead } = await import("@server/channels/providers/flipkart/flipkart.publish");
  const { MarketplaceUnavailableError } = await import("@server/channels/providers/marketplace-provider");
  const common = {
    findPages: async (_t: unknown, _a: unknown, query: { barcode: string | null }) => {
      if (fake.busy) throw new MarketplaceUnavailableError(429);
      fake.searched.push(query.barcode ?? "");
      return query.barcode?.endsWith("MATCH") ? [{ externalId: "B0MATCH", title: "Their page", imageUrl: null, matchedBy: "barcode" }] : [];
    },
  };
  const providers = {
    amazon: { ...common, listingRules: AMAZON_LISTING_RULES, theirsFromRead: amazonTheirsFromRead },
    flipkart: { ...common, listingRules: FLIPKART_LISTING_RULES, theirsFromRead: flipkartTheirsFromRead },
  };
  return { providerFor: (channel: "amazon" | "flipkart") => providers[channel] };
});

describe.skipIf(!isDisposableDb)("bulk run (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let runs: typeof import("@server/channels/bulk-run.service").bulkRunService;
  let listings: typeof import("@server/channels/platform-listing.service").platformListingService;
  let orgId: string;
  let categoryId: string;
  const connections: Record<string, string> = {};
  const stamp = Date.now();
  const TYPE = `br-type-${stamp}`;
  const CH = "amazon";
  const hadChannel: Record<string, boolean> = {};

  /** A product ready on Amazon: a mapped type with no facts asked, a photo big enough, a description. */
  const product = async (s: string, extra: { barcode?: string; familyId?: string; mirror?: "amazon" | "flipkart" } = {}) => {
    const { id } = await prisma.product.create({
      data: {
        name: `Scarf ${s}`, slug: `br-${stamp}-${s}`, description: "Soft.", price: 44_900, categoryId, thumbnail: "/brand/bhendi-bazaar.png",
        orgId, sku: `BR-${stamp}-${s}`, productType: TYPE, barcode: extra.barcode ?? null, familyId: extra.familyId ?? null,
      },
      select: { id: true },
    });
    const ref = `https://media.test/br-${stamp}-${s}`;
    const asset = await prisma.mediaAsset.create({ data: { orgId, kind: "IMAGE", ref, source: "UPLOAD", state: "READY", width: 1500, height: 1500 }, select: { id: true } });
    await prisma.productMedia.create({ data: { productId: id, kind: "IMAGE", ref, assetId: asset.id, position: 0, isThumbnail: true } });
    if (extra.mirror) {
      await prisma.channelListing.create({
        data: { connectionId: connections[extra.mirror], orgId, channel: extra.mirror, sku: `BR-${stamp}-${s}`, skuKey: `br-${stamp}-${s}`.toLowerCase(), externalId: `X${s}`, productId: id, linkSource: "SKU", linkedAt: new Date(), lastSeenAt: new Date(), title: `Scarf ${s}`, pricePaise: 44_900 },
      });
    }
    return id;
  };
  const mine = <T extends { productId: string }>(items: readonly T[], ids: readonly string[]) => items.filter((i) => ids.includes(i.productId));
  /** A change waiting on a listing already there, saved through the listing screen as a shop would. */
  const waitingChange = async (productId: string, channel: "amazon" | "flipkart") => {
    const opened = await listings.screen(orgId, productId, channel);
    await listings.save(orgId, productId, channel, { seenVersion: opened.version, overrides: { price: 39_900 } });
  };
  const drain = async (runId: string) => {
    for (let i = 0; i < 20 && (await prisma.bulkRun.findUniqueOrThrow({ where: { id: runId } })).state === "suggesting"; i++) await runs.suggest(runId);
  };
  const sendAll = async (runId: string) => {
    for (let i = 0; i < 20 && (await prisma.bulkRun.findUniqueOrThrow({ where: { id: runId } })).state === "sending"; i++) await runs.advance(runId);
  };

  const cleanup = async () => {
    await prisma.bulkRun.deleteMany({ where: { orgId } });
    await prisma.platformListing.deleteMany({ where: { orgId } });
    await prisma.channelListing.deleteMany({ where: { orgId, sku: { startsWith: `BR-${stamp}` } } });
    await prisma.product.deleteMany({ where: { orgId, slug: { startsWith: `br-${stamp}` } } });
    await prisma.productFamily.deleteMany({ where: { orgId, name: { startsWith: `BR family ${stamp}` } } });
    await prisma.mediaAsset.deleteMany({ where: { orgId, ref: { startsWith: `https://media.test/br-${stamp}` } } });
  };

  beforeAll(async () => {
    const { encryptSecret } = await import("@server/shared/crypto");
    ({ prisma } = await import("@server/shared/prisma"));
    ({ bulkRunService: runs } = await import("@server/channels/bulk-run.service"));
    ({ platformListingService: listings } = await import("@server/channels/platform-listing.service"));
    ({ orgId, categoryId } = await ensureFixtures());
    await prisma.productType.create({ data: { key: TYPE, label: "BR test type", facts: [], measures: [], variantAxis: [], kinds: [], factLabels: {}, labelFrom: [] } });
    for (const channel of ["amazon", "flipkart"] as const) {
      await prisma.channelCategoryMap.create({ data: { channel, productType: TYPE, theirCategory: "SCARF", fit: "EXACT", checkedOn: new Date(), publishes: true } });
      hadChannel[channel] = !!(await prisma.orgChannel.findUnique({ where: { orgId_channel: { orgId, channel } } }));
      await prisma.orgChannel.upsert({ where: { orgId_channel: { orgId, channel } }, create: { orgId, channel, enabled: true }, update: { enabled: true } });
      if (await prisma.channelConnection.findUnique({ where: { orgId_channel: { orgId, channel } } })) throw new Error(`fixture org already holds a ${channel} connection; this test makes its own`);
      connections[channel] = (await prisma.channelConnection.create({
        data: { orgId, channel, state: "CONNECTED", externalAccountId: `${channel}-br-${stamp}`, refreshToken: encryptSecret("refresh"), accessToken: encryptSecret("access"), accessTokenExpiresAt: new Date(Date.now() + 3_600_000) },
        select: { id: true },
      })).id;
    }
  });
  beforeEach(async () => {
    await cleanup();
    Object.assign(fake, { searched: [], busy: false });
  });
  afterAll(async () => {
    await cleanup();
    await prisma.channelConnection.deleteMany({ where: { id: { in: Object.values(connections) } } });
    for (const channel of ["amazon", "flipkart"]) if (!hadChannel[channel]) await prisma.orgChannel.deleteMany({ where: { orgId, channel } });
    await prisma.channelCategoryMap.deleteMany({ where: { productType: TYPE } });
    await prisma.productType.deleteMany({ where: { key: TYPE } });
  });

  it("suggests pages by barcode, families as families, and sends every ticked product through the publish claim (spec A3)", async () => {
    const family = await prisma.productFamily.create({ data: { orgId, name: `BR family ${stamp}`, variantAxis: ["colour"] }, select: { id: true } });
    const offer = await product("OFFER", { barcode: `890${stamp}MATCH` });
    const fresh = await product("NEW", { barcode: `890${stamp}NONE` });
    const plain = await product("PLAIN");
    const famA = await product("FAM-A", { familyId: family.id, barcode: `890${stamp}A-MATCH` });
    const famB = await product("FAM-B", { familyId: family.id });
    const there = await product("THERE", { mirror: "amazon" });
    await waitingChange(there, "amazon");
    const ids = [offer, fresh, plain, famA, famB, there];

    const started = await runs.start(orgId, "amazon");
    expect(started.state).toBe("suggesting");
    expect(mine(started.items, ids).map((i) => [i.productId, i.action, i.ticked]).sort()).toEqual(
      [[offer, "create", true], [fresh, "create", true], [plain, "create", true], [famA, "create", true], [famB, "create", true], [there, "update", true]].sort(),
    );

    await drain(started.id);
    // Only a product with a barcode and no family is searched: a family goes as a family, and a name alone is not a match.
    expect(fake.searched.sort()).toEqual([`890${stamp}MATCH`, `890${stamp}NONE`].sort());
    const reviewed = await runs.get(orgId, CH, started.id);
    expect(reviewed.state).toBe("reviewing");
    const page = (id: string) => reviewed.items.find((i) => i.productId === id)!.page;
    expect(page(offer)).toMatchObject({ mode: "offer", externalId: "B0MATCH", title: "Their page", chosen: false });
    expect(page(fresh)).toMatchObject({ mode: "new", chosen: false });
    expect(page(famA)).toMatchObject({ mode: "new", family: true });
    expect(reviewed.items.find((i) => i.productId === there)).toMatchObject({ page: null, fields: ["price"] });

    expect((await runs.send(orgId, CH, started.id, reviewed.version)).refused).toBe("pages_not_chosen");
    const accepted = await runs.change(orgId, CH, started.id, reviewed.version, { kind: "accept_all" });
    expect(accepted.version).toBe(reviewed.version + 1);
    const sent = await runs.send(orgId, CH, started.id, accepted.version);
    expect(sent).toMatchObject({ refused: null });

    await sendAll(started.id);
    const done = await runs.get(orgId, CH, started.id);
    expect(done.state).toBe("done");
    expect(done.progress.done).toBe(done.progress.of);
    for (const i of mine(done.items, ids)) expect([i.productId, i.outcome]).toEqual([i.productId, "queued"]);
    const rows = await prisma.platformListing.findMany({ where: { orgId }, select: { productId: true, familyId: true, publishState: true, createMode: true, targetExternalId: true } });
    const rowOf = (id: string) => rows.find((r) => r.productId === id)!;
    expect(rowOf(offer)).toMatchObject({ publishState: "sent", createMode: "offer", targetExternalId: "B0MATCH" });
    expect(rowOf(fresh)).toMatchObject({ publishState: "sent", createMode: "new" });
    expect(rowOf(there)).toMatchObject({ publishState: "sent", createMode: null });
    // The family's own page goes first; its members wait for it.
    expect(rows.find((r) => r.familyId === family.id)).toMatchObject({ publishState: "sent", createMode: "new" });
    expect([rowOf(famA).publishState, rowOf(famB).publishState]).toEqual(["sent", "sent"]);
  });

  it("sends nothing twice: a second run leaves what the first sent, and a run sent once is not sent again (spec A4)", async () => {
    const a = await product("TWICE-A");
    const b = await product("TWICE-B");
    const first = await runs.start(orgId, "amazon");
    await drain(first.id);
    const ready = await runs.change(orgId, CH, first.id, (await runs.get(orgId, CH, first.id)).version, { kind: "accept_all" });
    expect((await runs.send(orgId, CH, first.id, ready.version)).refused).toBeNull();
    // The same review sent again: the run is claimed already; starting again returns the run at work.
    expect((await runs.send(orgId, CH, first.id, ready.version)).refused).toBe("changed");
    expect((await runs.start(orgId, "amazon")).id).toBe(first.id);
    await sendAll(first.id);
    await sendAll(first.id);
    expect(await prisma.platformListing.count({ where: { orgId, productId: { in: [a, b] }, publishState: "sent" } })).toBe(2);

    const second = await runs.start(orgId, "amazon");
    expect(mine(second.items, [a, b])).toEqual([]);
  });

  it("says nothing new when every ticked product reached the marketplace since the review (spec A4, ux.md journey 3)", async () => {
    const a = await product("LATE");
    const run = await runs.start(orgId, "amazon");
    await drain(run.id);
    const ready = await runs.change(orgId, CH, run.id, (await runs.get(orgId, CH, run.id)).version, { kind: "tick", ticked: false, action: "create" });
    await runs.change(orgId, CH, run.id, ready.version, { kind: "tick", ticked: true, productIds: [a] });
    await prisma.platformListing.create({ data: { orgId, channel: "amazon", connectionId: connections.amazon, productId: a, sentAt: new Date(), publishState: "checking" } });
    expect((await runs.send(orgId, CH, run.id, ready.version + 1)).refused).toBe("nothing_new");
  });

  it("sends only what is ticked, and refuses a review that moved or products saved since (ux.md Refused, Stale)", async () => {
    const keep = await product("KEEP");
    const drop = await product("DROP");
    const run = await runs.start(orgId, "amazon");
    await drain(run.id);
    let view = await runs.change(orgId, CH, run.id, (await runs.get(orgId, CH, run.id)).version, { kind: "accept_all" });
    view = await runs.change(orgId, CH, run.id, view.version, { kind: "tick", ticked: false, productIds: [drop] });
    // Another tab's change at the old version loses.
    await expect(runs.change(orgId, CH, run.id, view.version - 1, { kind: "accept_all" })).rejects.toThrow(/Review again/);
    expect((await runs.send(orgId, CH, run.id, view.version - 1)).refused).toBe("changed");

    await new Promise((r) => setTimeout(r, 5));
    await prisma.product.update({ where: { id: keep }, data: { description: "Softer." } });
    expect(await runs.send(orgId, CH, run.id, view.version)).toMatchObject({ refused: "stale", stale: 1 });

    // Reviewed again: a new run sees the product as it is now.
    const again = await runs.start(orgId, "amazon");
    await drain(again.id);
    let next = await runs.change(orgId, CH, again.id, (await runs.get(orgId, CH, again.id)).version, { kind: "accept_all" });
    next = await runs.change(orgId, CH, again.id, next.version, { kind: "tick", ticked: false, productIds: [drop] });
    expect((await prisma.bulkRun.findUniqueOrThrow({ where: { id: run.id } })).state).toBe("superseded");
    expect((await runs.send(orgId, CH, again.id, next.version)).refused).toBeNull();
    await sendAll(again.id);
    expect(await prisma.platformListing.findFirst({ where: { productId: keep } })).toMatchObject({ publishState: "sent" });
    expect(await prisma.platformListing.findFirst({ where: { productId: drop } })).toBeNull();
  });

  it("claims a run once when two Sends race, and leaves a product saved after the claim unsent (spec hazard)", async () => {
    const a = await product("RACE-A");
    const b = await product("RACE-B");
    const run = await runs.start(orgId, "amazon");
    await drain(run.id);
    const view = await runs.change(orgId, CH, run.id, (await runs.get(orgId, CH, run.id)).version, { kind: "accept_all" });
    const both = await Promise.all([runs.send(orgId, CH, run.id, view.version), runs.send(orgId, CH, run.id, view.version)]);
    expect(both.map((r) => r.refused).sort()).toEqual(["changed", null].sort());

    await new Promise((r) => setTimeout(r, 5));
    await prisma.product.update({ where: { id: b }, data: { description: "Changed after Send." } });
    await sendAll(run.id);
    const done = await runs.get(orgId, CH, run.id);
    expect(mine(done.items, [a, b]).map((i) => [i.productId, i.outcome, i.reason])).toEqual([[a, "queued", null], [b, "refused", "changed"]].sort((x, y) => String(x[0]).localeCompare(String(y[0]))));
    expect(await prisma.platformListing.findFirst({ where: { productId: b } })).toBeNull();
  });

  it("sets aside a run that stopped at work, so the shop is never stuck with it (review 1)", async () => {
    await product("STALL");
    const run = await runs.start(orgId, "amazon");
    expect((await runs.start(orgId, "amazon")).id).toBe(run.id);
    await prisma.$executeRaw`UPDATE "BulkRun" SET "updatedAt" = ${new Date(Date.now() - 3_600_000)} WHERE id = ${run.id}`;
    const next = await runs.start(orgId, "amazon");
    expect(next.id).not.toBe(run.id);
    expect((await prisma.bulkRun.findUniqueOrThrow({ where: { id: run.id } })).state).toBe("superseded");
  });

  it("asks Flipkart for changes only: its new products are made in Seller Hub (spec R8)", async () => {
    const ready = await product("FK-READY");
    const there = await product("FK-THERE", { mirror: "flipkart" });
    await waitingChange(there, "flipkart");
    const run = await runs.start(orgId, "flipkart");
    expect(run).toMatchObject({ state: "reviewing", createsHere: false });
    expect(mine(run.items, [ready, there]).map((i) => [i.productId, i.action])).toEqual([[there, "update"]]);
  });

  it("asks a busy marketplace again rather than calling every product a new page", async () => {
    await product("BUSY", { barcode: `890${stamp}MATCH` });
    const run = await runs.start(orgId, "amazon");
    fake.busy = true;
    await expect(runs.suggest(run.id)).rejects.toThrow(/unavailable/i);
    expect((await runs.get(orgId, CH, run.id)).suggested.done).toBe(0);
  });
});
