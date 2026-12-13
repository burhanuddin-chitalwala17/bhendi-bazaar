/**
 * A WhatsApp number's existing catalogue read onto the Listings page, against a real database with Meta
 * stubbed at `fetch` (whatsapp-catalogue-import unit 1, D1, D2): 40 items land to settle, an item whose
 * retailer id is one of our SKUs links by itself (Q1), an empty catalogue needs no settling, a later read
 * never reopens it, and the read is Social selling's, not Channels' (Q7).
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const RUN = Date.now();
const WABA = `31${RUN}`;
const SKU = `WA-SKU-${RUN}`;

type Answer = { status: number; body: unknown };
const json = (a: Answer) => new Response(JSON.stringify(a.body), { status: a.status, headers: { "content-type": "application/json" } });

/** Forty items over two pages; the first carries one of our SKUs. */
function catalogue(count: number) {
  const items = Array.from({ length: count }, (_, i) => ({ id: `9${RUN}${i}`, retailer_id: i === 0 ? SKU : `WA-${RUN}-${i}`, name: `Kashmiri shawl ${i}`, price: "₹1,299.00" }));
  return async (url: string) => {
    if (url.includes(`/${WABA}/product_catalogs`)) return json({ status: 200, body: { data: count < 0 ? [] : [{ id: `CAT${RUN}` }] } });
    if (url.includes("after=NEXT")) return json({ status: 200, body: { data: items.slice(25) } });
    if (url.includes(`/CAT${RUN}/products`)) {
      return json({ status: 200, body: { data: items.slice(0, 25), paging: items.length > 25 ? { cursors: { after: "NEXT" }, next: "https://next" } : undefined } });
    }
    throw new Error(`unexpected call ${url}`);
  };
}

describe.skipIf(!isDisposableDb)("WhatsApp catalogue read (local db)", () => {
  let orgId = "";
  let userId = "";
  let categoryId = "";
  let productId = "";

  const feature = async (enabled: boolean) => {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.orgFeature.upsert({
      where: { orgId_feature: { orgId, feature: "social_selling" } },
      create: { orgId, feature: "social_selling", enabled },
      update: { enabled },
    });
  };

  const cleanup = async () => {
    const { prisma } = await import("@server/shared/prisma");
    await prisma.channelListing.deleteMany({ where: { orgId, channel: "whatsapp" } });
    await prisma.channelConnection.deleteMany({ where: { orgId, channel: "whatsapp" } });
  };

  async function connected(): Promise<string> {
    const { prisma } = await import("@server/shared/prisma");
    const { encryptSecret } = await import("@server/shared/crypto");
    const row = await prisma.channelConnection.create({
      data: {
        orgId, channel: "whatsapp", state: "CONNECTED", externalBusinessId: WABA, externalPhoneId: `41${RUN}`,
        accessToken: encryptSecret("EAAGbusiness-token-value"), connectedById: userId, connectedAt: new Date(),
      },
      select: { id: true },
    });
    return row.id;
  }

  beforeAll(async () => {
    ({ orgId, userId, categoryId } = await ensureFixtures());
    vi.stubEnv("META_APP_ID", "1000000003");
    vi.stubEnv("META_APP_SECRET", "catalogue-import-secret-long");
    const { prisma } = await import("@server/shared/prisma");
    productId = (
      await prisma.product.create({
        data: {
          name: `Settle shawl ${RUN}`, slug: `settle-shawl-${RUN}`, description: "Created by whatsapp-catalogue-import.test.ts",
          price: 129_900, thumbnail: "https://placehold.co/600x600", categoryId, orgId, sku: SKU,
        },
        select: { id: true },
      })
    ).id;
  });

  beforeEach(async () => {
    await cleanup();
    await feature(true);
  });

  afterEach(() => vi.unstubAllGlobals());

  afterAll(async () => {
    await cleanup();
    const { prisma } = await import("@server/shared/prisma");
    await prisma.product.delete({ where: { id: productId } });
    vi.unstubAllEnvs();
  });

  it("a shop whose catalogue holds 40 items lands on Settle with 40 items (spec A1, Q1)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { channelImportService } = await import("@server/channels/channel-import.service");
    const id = await connected();
    vi.stubGlobal("fetch", catalogue(40));

    const outcome = await channelImportService.runRead(id);
    expect(outcome).toMatchObject({ claimed: true, seen: 40, linked: 1 });

    const page = await channelImportService.listingsPage(orgId, "whatsapp", "notLinked", null, 1);
    expect(page.label).toBe("WhatsApp");
    expect(page.counts).toMatchObject({ linked: 1, notLinked: 39 });
    expect(page.read.state).toBe("DONE");
    const linked = await prisma.channelListing.findFirstOrThrow({ where: { connectionId: id, sku: SKU } });
    expect(linked).toMatchObject({ productId, linkSource: "SKU", pricePaise: 129_900 });
    expect((await prisma.channelConnection.findUniqueOrThrow({ where: { id } })).settleState).toBe("OPEN");
  });

  it("a number with no catalogue needs no settling, and a later read never reopens it (R1)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { channelImportService } = await import("@server/channels/channel-import.service");
    const id = await connected();
    vi.stubGlobal("fetch", catalogue(-1));
    expect(await channelImportService.runRead(id)).toMatchObject({ claimed: true, seen: 0 });
    expect((await prisma.channelConnection.findUniqueOrThrow({ where: { id } })).settleState).toBe("DONE");

    vi.stubGlobal("fetch", catalogue(3));
    expect(await channelImportService.runRead(id)).toMatchObject({ claimed: true, seen: 3 });
    expect((await prisma.channelConnection.findUniqueOrThrow({ where: { id } })).settleState).toBe("DONE");
  });

  it("a catalogue Meta refuses to show ends the step UNREADABLE, and the card says so (spec A6, R9, D6)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { channelImportService } = await import("@server/channels/channel-import.service");
    const { channelConnectionService } = await import("@server/channels/channel-connection.service");
    const id = await connected();
    vi.stubGlobal("fetch", async () => json({ status: 403, body: { error: { code: 10 } } }));
    expect(await channelImportService.runRead(id)).toMatchObject({ stopped: "not_allowed" });
    expect(await prisma.channelConnection.findUniqueOrThrow({ where: { id } })).toMatchObject({ state: "CONNECTED", settleState: "UNREADABLE" });
    expect((await channelConnectionService.overview(orgId)).whatsapp?.settle).toEqual({ state: "UNREADABLE", toSettle: 0 });
  });

  it("Read again that reads an unreadable catalogue opens the settle with its items on the card (Q12)", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { channelImportService } = await import("@server/channels/channel-import.service");
    const { channelConnectionService } = await import("@server/channels/channel-connection.service");
    const id = await connected();
    await prisma.channelConnection.update({ where: { id }, data: { settleState: "UNREADABLE" } });
    vi.stubGlobal("fetch", catalogue(3));
    await channelImportService.runRead(id);
    expect((await prisma.channelConnection.findUniqueOrThrow({ where: { id } })).settleState).toBe("OPEN");
    expect((await channelConnectionService.overview(orgId)).whatsapp?.settle).toEqual({ state: "OPEN", toSettle: 2 });
  });

  it("a revoked token turns the number Needs reconnecting and stops the read", async () => {
    const { prisma } = await import("@server/shared/prisma");
    const { channelImportService } = await import("@server/channels/channel-import.service");
    const id = await connected();
    vi.stubGlobal("fetch", async () => json({ status: 400, body: { error: { code: 190 } } }));
    expect(await channelImportService.runRead(id)).toMatchObject({ stopped: "auth" });
    const row = await prisma.channelConnection.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ state: "NEEDS_RECONNECT", readState: "STOPPED", settleState: null });
  });

  it("reading and leaving off a WhatsApp item is Social selling's, not Channels' (Q7)", async () => {
    const { channelImportService } = await import("@server/channels/channel-import.service");
    const id = await connected();
    vi.stubGlobal("fetch", catalogue(2));
    await channelImportService.runRead(id);
    const page = await channelImportService.listingsPage(orgId, "whatsapp", "notLinked", null, 1);
    const item = page.listings.find((l) => l.sku !== SKU)!;

    expect(await channelImportService.mayRead(id)).toEqual({ channel: "whatsapp", allowed: true });
    await channelImportService.leaveOff(orgId, userId, item.id);
    await channelImportService.bringBack(orgId, item.id);

    await feature(false);
    expect(await channelImportService.mayRead(id)).toEqual({ channel: "whatsapp", allowed: false });
    const { FeatureLockedError } = await import("@server/shared/domain-error");
    await expect(channelImportService.requestRead(orgId, "whatsapp")).rejects.toBeInstanceOf(FeatureLockedError);
    await expect(channelImportService.leaveOff(orgId, userId, item.id)).rejects.toBeInstanceOf(FeatureLockedError);
  });
});
