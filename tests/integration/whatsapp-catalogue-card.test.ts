/**
 * The WhatsApp card's catalogue line, its details and Sync now against a real database (whatsapp-catalogue
 * unit 4, D7, R9, R10): counts by state and why, Meta's reasons for refused items, products named only
 * when they are the shop's own, and one waiting sync however often Sync now is tapped.
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const RUN = Date.now();

describe.skipIf(!isDisposableDb)("WhatsApp catalogue card (local db)", () => {
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  let orgId = "";
  let otherOrgId = "";
  let connectionId = "";

  beforeAll(async () => {
    fixtures = await ensureFixtures();
    const { prisma } = await import("@server/shared/prisma");
    const org = (code: string) =>
      prisma.org.create({
        data: { code: `${code}${RUN}`, handle: `${code.toLowerCase()}-${RUN}`, name: `${code} Shop`, email: `${code.toLowerCase()}${RUN}@example.invalid`, profile: { create: {} }, listingDefaults: { create: {} } },
        select: { id: true },
      });
    orgId = (await org("WCC")).id;
    otherOrgId = (await org("WCO")).id;
    await prisma.orgFeature.create({ data: { orgId, feature: "social_selling", enabled: true } });
  });

  beforeEach(async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { encryptSecret } = await import("@server/shared/crypto");
    connectionId = (
      await prisma.channelConnection.create({
        data: { orgId, channel: "whatsapp", state: "CONNECTED", externalBusinessId: `71${RUN}`, externalPhoneId: `81${RUN}`, externalAccountKind: "cloud", accessToken: encryptSecret("EAAGcard-token-value"), connectedById: fixtures.userId, connectedAt: new Date() },
        select: { id: true },
      })
    ).id;
    await prisma.whatsAppCatalogue.create({ data: { connectionId, catalogueId: `91${RUN}`, phoneId: `81${RUN}`, state: "LIVE" } });
  });

  afterEach(async () => {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.deleteMany({ where: { orgId } });
    await prisma.product.deleteMany({ where: { orgId: { in: [orgId, otherOrgId] } } });
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = ${orgId}`;
  });

  afterAll(async () => {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.orgFeature.deleteMany({ where: { orgId } });
    await prisma.org.deleteMany({ where: { id: { in: [orgId, otherOrgId] } } });
  });

  let n = 0;
  async function aProduct(owner = orgId) {
    const { prisma } = await import("@server/shared/prisma");
    const name = `wcc-${RUN}-${++n}`;
    return (
      await prisma.product.create({
        data: { name, slug: name, description: "d", price: 10_000, weight: 1, thumbnail: "https://cdn.example.invalid/x.jpg", categoryId: fixtures.categoryId, orgId: owner },
        select: { id: true, name: true },
      })
    );
  }

  async function item(productId: string, state: string, more: { reasonCode?: string; metaReason?: string; batchId?: string } = {}) {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.catalogueItem.create({ data: { connectionId, productId, retailerId: productId, state, ...more } });
  }

  let made = Date.now() - 3_600_000;
  async function batch(state: string, finishedAt: Date | null) {
    const { prisma } = await import("@server/shared/prisma");
    // Each a second apart: the latest batch is read by createdAt.
    const createdAt = new Date((made += 1_000));
    return (await prisma.catalogueBatch.create({ data: { connectionId, kind: "SYNC", state, itemCount: 1, finishedAt, createdAt }, select: { id: true } })).id;
  }

  const view = async () => (await import("@server/channels/whatsapp-catalogue/catalogue-view.service")).whatsappCatalogueView;

  it("counts what is in, left out by why and refused, from the last finished batch (spec A5, A6)", async () => {
    const finished = new Date(Date.now() - 3 * 60_000);
    await batch("DONE", finished);
    const [a, b, c, d, e] = await Promise.all([aProduct(), aProduct(), aProduct(), aProduct(), aProduct()]);
    await item(a.id, "SENT");
    await item(b.id, "SENT");
    await item(c.id, "LEFT_OUT", { reasonCode: "ai_only" });
    await item(d.id, "LEFT_OUT", { reasonCode: "not_live" });
    await item(e.id, "REFUSED", { metaReason: "Image is too small." });

    const line = await (await view()).line(orgId);
    expect(line).toMatchObject({ line: "success", inCatalogue: 2, leftOut: 1, leftOutBy: { ai_only: 1 }, refused: 1, updatedAt: finished.toISOString() });

    const details = await (await view()).details(orgId);
    expect(details?.inCatalogue).toBe(2);
    expect(details?.leftOut).toEqual([{ reason: "ai_only", count: 1, products: [{ productId: c.id, name: c.name, metaReason: null }] }]);
    expect(details?.refused).toEqual({ count: 1, products: [{ productId: e.id, name: e.name, metaReason: "Image is too small." }] });
  });

  it("a sync that had nothing to send still counts as an update (Q20)", async () => {
    const p = await aProduct();
    await item(p.id, "SENT");
    await batch("DONE", new Date(Date.now() - 2 * 3_600_000));
    const ran = new Date(Date.now() - 1_000);
    const { catalogueRepository } = await import("@server/channels/whatsapp-catalogue/catalogue.repository");
    await catalogueRepository.synced(connectionId, ran);
    expect((await (await view()).line(orgId))?.updatedAt).toBe(ran.toISOString());
  });

  it("names only the shop's own products", async () => {
    const foreign = await aProduct(otherOrgId);
    await item(foreign.id, "REFUSED", { metaReason: "x" });
    const details = await (await view()).details(orgId);
    expect(details?.refused.products).toEqual([]);
  });

  it("is Retryable when the latest batch ended with its items still waiting, First use before any finished", async () => {
    const p = await aProduct();
    const failed = await batch("DONE", null);
    await item(p.id, "PENDING", { batchId: failed });
    expect((await (await view()).line(orgId))?.line).toBe("first_use");
    await batch("DONE", new Date(Date.now() - 60_000));
    const latest = await batch("DONE", new Date());
    const { prisma } = await import("@server/shared/prisma");
    await prisma.catalogueItem.updateMany({ where: { connectionId }, data: { batchId: latest } });
    expect((await (await view()).line(orgId))?.line).toBe("retryable");
  });

  it("says updates stopped once the number needs reconnecting, and nothing while settling (spec A7)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelConnection.update({ where: { id: connectionId }, data: { state: "NEEDS_RECONNECT" } });
    expect((await (await view()).line(orgId))?.line).toBe("stopped");
    expect((await (await view()).syncNow(orgId)).result).toBe("not_live");
    await prisma.whatsAppCatalogue.update({ where: { connectionId }, data: { state: "SETTLING" } });
    expect(await (await view()).line(orgId)).toBeNull();
  });

  it("Sync now queues one sync, however often it is tapped", async () => {
    const v = await view();
    expect((await v.syncNow(orgId)).result).toBe("queued");
    expect((await v.syncNow(orgId)).result).toBe("queued");
    const { prisma } = await import("@server/shared/prisma");
    const [{ n: queued }] = await prisma.$queryRaw<Array<{ n: bigint }>>`SELECT count(*) AS n FROM pgboss.job WHERE data->>'type' = 'channels.catalogue-sync' AND data->'payload'->>'connectionId' = ${connectionId}`;
    expect(Number(queued)).toBe(1);
  });
});
