/**
 * "Where it will sell" against a real schema (sale-preview D1): readiness per marketplace joined with whether a listing can
 * be made from here, the family rule, the plan and the shop's feeds. Marketplaces are never called; the providers are stubbed
 * to their declared rules.
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { isDisposableDb, ensureFixtures, setAnswers } from "../helpers/test-db";
import { makeDraft } from "../helpers/draft-fixture";

vi.mock("@server/channels/providers", async () => {
  const { AMAZON_LISTING_RULES, amazonTheirsFromRead } = await import("@server/channels/providers/amazon/amazon.publish");
  const { FLIPKART_LISTING_RULES, flipkartTheirsFromRead } = await import("@server/channels/providers/flipkart/flipkart.publish");
  const providers = {
    amazon: { listingRules: AMAZON_LISTING_RULES, theirsFromRead: amazonTheirsFromRead },
    flipkart: { listingRules: FLIPKART_LISTING_RULES, theirsFromRead: flipkartTheirsFromRead },
  };
  return { providerFor: (channel: "amazon" | "flipkart") => providers[channel] };
});

describe.skipIf(!isDisposableDb)("where it will sell (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let places: typeof import("@server/channels/sell-places.service").sellPlacesService;
  let listings: typeof import("@server/channels/platform-listing.service").platformListingService;
  let maps: typeof import("@server/listing/channel-map.repository").channelMapRepository;
  let orgId: string;
  let otherOrgId: string;
  let categoryId: string;
  let lockedOrgId: string;
  let typedCategoryId: string;

  const stamp = `sp-${Date.now().toString(36)}`;
  const typeKey = `${stamp}-abaya`;
  const bareType = `${stamp}-bare`;
  const node = `${stamp}-node`;
  const colour = `${stamp}-black`;
  const checkedOn = new Date("2026-12-01");
  const productIds: string[] = [];
  const familyIds: string[] = [];

  const make = async (over: { org?: string; type?: string | null; facts?: Record<string, unknown>; familyId?: string; media?: string[]; description?: string; sale?: boolean; marks?: Record<string, string>; stock?: number } = {}) => {
    const org = over.org ?? orgId;
    const { id } = await makeDraft(org, { name: `${stamp} item`, description: over.description ?? "Soft nida.", productType: over.type === undefined ? typeKey : over.type, familyId: over.familyId, suggestionMarks: over.marks ?? {}, putOnSaleAt: over.sale ? new Date() : null, madeAsDraft: false, price: 129_900, categoryId, ...(over.sale ? { slug: `${stamp}-${Math.random().toString(36).slice(2, 8)}`, thumbnail: "/brand/bhendi-bazaar.png" } : {}) });
    productIds.push(id);
    if (over.facts) await setAnswers(id, { facts: Object.fromEntries(Object.entries(over.facts).map(([k, v]) => [k, { value: v, origin: "product" }])) });
    for (const [i, ref] of (over.media ?? []).entries()) await prisma.productMedia.create({ data: { productId: id, kind: "IMAGE", ref, position: i } });
    if (over.stock !== undefined) {
      const { orgAddressId } = await ensureFixtures();
      await prisma.productStock.create({ data: { productId: id, orgAddressId, quantity: over.stock } });
    }
    return id;
  };

  const connect = async (org: string, channel: "amazon" | "flipkart", state = "CONNECTED") =>
    prisma.channelConnection.upsert({ where: { orgId_channel: { orgId: org, channel } }, create: { orgId: org, channel, state, externalAccountId: `${channel}-${stamp}`, refreshToken: "sealed-test" }, update: { state }, select: { id: true } });
  const disconnect = async (org: string) => {
    await prisma.platformListing.deleteMany({ where: { orgId: org } });
    await prisma.channelConnection.deleteMany({ where: { orgId: org } });
  };
  const feedOn = async (org: string, channel: "google" | "meta", enabled: boolean) =>
    prisma.orgChannel.upsert({ where: { orgId_channel: { orgId: org, channel } }, create: { orgId: org, channel, enabled }, update: { enabled } });

  beforeEach(async () => {
    await disconnect(orgId);
    await disconnect(lockedOrgId);
    await prisma.orgChannel.deleteMany({ where: { orgId } });
  });

  const amazon = async (id: string, org = orgId) => (await places.forProduct(org, id)).marketplaces.find((m) => m.channel === "amazon");

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ sellPlacesService: places } = await import("@server/channels/sell-places.service"));
    ({ platformListingService: listings } = await import("@server/channels/platform-listing.service"));
    ({ channelMapRepository: maps } = await import("@server/listing/channel-map.repository"));
    ({ orgId, otherOrgId, categoryId } = await ensureFixtures());

    for (const key of [typeKey, bareType]) {
      await prisma.productType.create({ data: { key, label: key, facts: ["colour"], measures: [], variantAxis: [], kinds: [], factLabels: {}, labelFrom: [] } });
    }
    await maps.setCategory({ channel: "amazon", productType: typeKey, kind: null, theirCategory: node, fit: "EXACT", checkedOn });
    await maps.setAttribute({ channel: "amazon", theirCategory: node, fact: "colour", theirAttribute: "color", required: true, checkedOn });
    await maps.setValue({ channel: "amazon", list: "colour", valueKey: colour, theirValue: "Black", checkedOn });
    // A type with no row for Flipkart still reads Flipkart's own reason first.
    await maps.setCategory({ channel: "flipkart", productType: typeKey, kind: null, theirCategory: node, fit: "EXACT", checkedOn });

    // A shop of its own that holds no plan, so the lock is real and no fixture is repointed.
    lockedOrgId = (await prisma.org.create({ data: { code: `${stamp}-LOCK`.toUpperCase(), handle: `${stamp}-lock`, name: "No plan shop", email: `${stamp}@example.invalid`, profile: { create: {} }, listingDefaults: { create: {} } }, select: { id: true } })).id;

    typedCategoryId = (await prisma.category.create({ data: { name: `${stamp} cat`, slug: `${stamp}-cat`, description: "x", heroImage: "/brand/bhendi-bazaar.png", productType: typeKey }, select: { id: true } })).id;

    await disconnect(orgId);
    await prisma.orgChannel.deleteMany({ where: { orgId } });
  });

  afterAll(async () => {
    await disconnect(orgId);
    await disconnect(lockedOrgId);
    await prisma.orgChannel.deleteMany({ where: { orgId: { in: [orgId, lockedOrgId] } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.productFamily.deleteMany({ where: { id: { in: familyIds } } });
    await prisma.channelCategoryMap.deleteMany({ where: { productType: { in: [typeKey, bareType] } } });
    await prisma.channelAttributeMap.deleteMany({ where: { theirCategory: node } });
    await prisma.channelValueMap.deleteMany({ where: { valueKey: colour } });
    await prisma.org.deleteMany({ where: { id: lockedOrgId } });

    await prisma.category.deleteMany({ where: { id: typedCategoryId } });
    await prisma.productType.deleteMany({ where: { key: { in: [typeKey, bareType] } } });
  });

  it("shows only Bhendi-Bazaar.Com's own state when nothing is connected and no feed is on (ux.md P3 Empty)", async () => {
    const id = await make({ facts: { colour } });
    const read = await places.forProduct(orgId, id);
    expect(read.marketplaces).toEqual([]);
    expect(read.feeds.map((f) => f.state)).toEqual(["off", "off"]);
  });

  it("reads Amazon as needing the fact it asks, and ready once that is answered (spec A3)", async () => {
    await connect(orgId, "amazon");
    const id = await make();
    const needs = await amazon(id);
    expect(needs).toMatchObject({ state: "needs", needs: ["Colour"], moreNeeds: 0 });
    await setAnswers(id, { facts: { colour: { value: colour, origin: "product" } } });
    expect(await amazon(id)).toMatchObject({ state: "ready", needs: [] });
    await disconnect(orgId);
  });

  it("lists Flipkart as made in its hub and keeps it visible, never hidden (Q7, ADR-0053)", async () => {
    await connect(orgId, "flipkart");
    const id = await make({ facts: { colour } });
    expect((await places.forProduct(orgId, id)).marketplaces.map((m) => [m.channel, m.state])).toEqual([["flipkart", "made_in_hub"]]);
    await disconnect(orgId);
  });

  it("reads a family member as listing with its family, and a type with no marketplace category as having none (Q13)", async () => {
    await connect(orgId, "amazon");
    const family = await prisma.productFamily.create({ data: { orgId, name: `${stamp} family`, productType: typeKey, variantAxis: [] }, select: { id: true } });
    familyIds.push(family.id);
    const member = await make({ facts: { colour }, familyId: family.id });
    expect(await amazon(member)).toMatchObject({ state: "family" });
    const bare = await make({ type: bareType });
    expect(await amazon(bare)).toMatchObject({ state: "no_category" });
    const untyped = await make({ type: null });
    expect(await amazon(untyped)).toMatchObject({ state: "no_category" });
    await disconnect(orgId);
  });

  it("reads a lapsed connection as needing to reconnect (P3 Terminal)", async () => {
    await connect(orgId, "amazon", "NEEDS_RECONNECT");
    const id = await make({ facts: { colour } });
    expect(await amazon(id)).toMatchObject({ state: "reconnect" });
    await disconnect(orgId);
  });

  it("reads every marketplace as locked for a shop without the Channels plan, still listed (Q3, spec A11)", async () => {
    await connect(lockedOrgId, "amazon");
    await connect(lockedOrgId, "flipkart");
    const id = await make({ org: lockedOrgId, facts: { colour } });
    const read = await places.forProduct(lockedOrgId, id);
    expect(read.marketplaces.map((m) => [m.channel, m.state])).toEqual([["amazon", "locked"], ["flipkart", "locked"]]);
    await disconnect(lockedOrgId);
  });

  it("answers one row unread when its state cannot be read, and the other rows still return (P3 Retryable)", async () => {
    await connect(orgId, "amazon");
    await connect(orgId, "flipkart");
    const id = await make({ facts: { colour }, sale: true, media: ["/brand/bhendi-bazaar.png"], stock: 3 });
    const spy = vi.spyOn(listings, "placeStatuses").mockRejectedValue(new Error("down"));
    try {
      const read = await places.forProduct(orgId, id);
      expect(read.marketplaces.find((m) => m.channel === "amazon")?.state).toBe("unread");
      // A hard reason needs no read, so Flipkart's own row is still its own.
      expect(read.marketplaces.find((m) => m.channel === "flipkart")?.state).toBe("made_in_hub");
      expect(read.feeds).toHaveLength(2);
    } finally {
      spy.mockRestore();
      await disconnect(orgId);
    }
  });

  it("shows a feed the shop turned on as included, and a product without a photograph as not in it, with why (spec A4)", async () => {
    await feedOn(orgId, "google", true);
    await feedOn(orgId, "meta", false);
    const bare = await make({ facts: { colour } });
    const photographed = await make({ facts: { colour }, media: ["/brand/bhendi-bazaar.png"], stock: 0 });
    const noPhoto = (await places.forProduct(orgId, bare)).feeds;
    expect(noPhoto).toEqual([
      { channel: "google", state: "not_in_feed", gap: "no_photo", outOfStock: false },
      { channel: "meta", state: "off", gap: null, outOfStock: false },
    ]);
    const withPhoto = (await places.forProduct(orgId, photographed)).feeds;
    expect(withPhoto[0]).toEqual({ channel: "google", state: "included", gap: null, outOfStock: true });
    await prisma.orgChannel.deleteMany({ where: { orgId } });
  });

  it("shows a feed as locked for a shop without the Channels plan, as the feed itself leaves such a shop out (feature-access D10)", async () => {
    await feedOn(lockedOrgId, "google", true);
    const id = await make({ org: lockedOrgId, facts: { colour }, media: ["/brand/bhendi-bazaar.png"] });
    expect((await places.forProduct(lockedOrgId, id)).feeds.map((f) => [f.channel, f.state])).toEqual([["google", "locked"], ["meta", "off"]]);
  });

  it("counts the fields still marked as suggested (spec A10)", async () => {
    const id = await make({ facts: { colour }, marks: { name: "w1", description: "w2" } });
    expect((await places.forProduct(orgId, id)).marked).toBe(2);
    expect((await places.forProduct(orgId, await make({ facts: { colour } }))).marked).toBe(0);
  });

  it("reads the device's unsaved values and writes nothing (Q12, spec A3)", async () => {
    await connect(orgId, "amazon");
    await feedOn(orgId, "google", true);
    const id = await make();
    const before = await prisma.product.findUniqueOrThrow({ where: { id }, select: { version: true, updatedAt: true, description: true } });
    const counts = async () => [await prisma.productMedia.count({ where: { productId: id } }), await prisma.platformListing.count({ where: { orgId } }), await prisma.product.count({ where: { orgId } })];
    const rowsBefore = await counts();

    const unsaved = await places.preview(orgId, id, { categoryId: typedCategoryId, kind: null, facts: { colour }, description: "Typed just now", photos: ["/brand/bhendi-bazaar.png"] });
    const missing = await places.preview(orgId, id, { categoryId: typedCategoryId, kind: null, facts: {} });
    // The saved product has no colour and no photograph; the device's values answer the colour and add one.
    expect(unsaved.marketplaces.map((m) => [m.channel, m.state])).toEqual([["amazon", "ready"]]);
    expect(missing.marketplaces[0]).toMatchObject({ state: "needs", needs: ["Colour"] });
    expect(unsaved.feeds[0]).toMatchObject({ channel: "google", state: "included" });
    // The saved product has no photograph, so the saved read differs from the unsaved one.
    expect((await places.forProduct(orgId, id)).feeds[0]).toMatchObject({ state: "not_in_feed", gap: "no_photo" });

    expect(await prisma.product.findUniqueOrThrow({ where: { id }, select: { version: true, updatedAt: true, description: true } })).toEqual(before);
    expect(await counts()).toEqual(rowsBefore);
    await disconnect(orgId);
    await prisma.orgChannel.deleteMany({ where: { orgId } });
  });

  it("is not found for another shop's product, on both reads (org scoping)", async () => {
    const id = await make({ org: otherOrgId, facts: { colour } });
    await expect(places.forProduct(orgId, id)).rejects.toThrow(/Product/);
    await expect(places.preview(orgId, id, { categoryId })).rejects.toThrow(/Product/);
    await expect(places.keep(orgId, [id], ["amazon"])).rejects.toThrow(/Product/);
  });

  describe("keep (D2, ADR-0053, spec A5)", () => {
    it("drops only a hard reason and reports it, never a marketplace that merely needs facts", async () => {
      await connect(orgId, "amazon");
      await connect(orgId, "flipkart");
      const needing = await make();
      const family = await prisma.productFamily.create({ data: { orgId, name: `${stamp} keep family`, productType: typeKey, variantAxis: [] }, select: { id: true } });
      familyIds.push(family.id);
      const member = await make({ facts: { colour }, familyId: family.id });
      const ready = await make({ facts: { colour } });

      const kept = await places.keep(orgId, [needing, member, ready], ["amazon", "flipkart"]);
      expect(kept).toEqual([
        { productId: needing, kept: ["amazon"], dropped: [{ channel: "flipkart", reason: "made_in_hub" }] },
        { productId: member, kept: [], dropped: [{ channel: "amazon", reason: "family" }, { channel: "flipkart", reason: "made_in_hub" }] },
        { productId: ready, kept: ["amazon"], dropped: [{ channel: "flipkart", reason: "made_in_hub" }] },
      ]);
      await disconnect(orgId);
    });

    it("drops a lapsed connection, a missing category, a channel never connected and a shop without the plan", async () => {
      await connect(orgId, "amazon", "NEEDS_RECONNECT");
      const typed = await make({ facts: { colour } });
      expect((await places.keep(orgId, [typed], ["amazon"]))[0].dropped).toEqual([{ channel: "amazon", reason: "reconnect" }]);
      await disconnect(orgId);

      expect((await places.keep(orgId, [typed], ["amazon"]))[0].dropped).toEqual([{ channel: "amazon", reason: "reconnect" }]);

      await connect(orgId, "amazon");
      const bare = await make({ type: bareType });
      expect((await places.keep(orgId, [bare], ["amazon"]))[0].dropped).toEqual([{ channel: "amazon", reason: "no_category" }]);
      await disconnect(orgId);

      await connect(lockedOrgId, "amazon");
      const mine = await make({ org: lockedOrgId, facts: { colour } });
      expect((await places.keep(lockedOrgId, [mine], ["amazon"]))[0]).toEqual({ productId: mine, kept: [], dropped: [{ channel: "amazon", reason: "locked" }] });
      await disconnect(lockedOrgId);
    });

    it("keeps nothing and reads nothing for an empty list of channels", async () => {
      const id = await make({ facts: { colour } });
      expect(await places.keep(orgId, [id], [])).toEqual([{ productId: id, kept: [], dropped: [] }]);
    });
  });

  describe("the bulk selection and the chat's send (D5, D6; spec A9)", () => {
    const jobCount = async (productId: string) => {
      const queue = await import("@server/shared/jobs/jobs.config");
      return Number((await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*)::bigint AS n FROM ${queue.JOBS_SCHEMA}.job WHERE name = $1 AND data->>'type' = 'channels.start-listings' AND data->'payload'->>'productId' = $2`, queue.JOBS_QUEUE, productId))[0].n);
    };

    it("counts each marketplace per product: ready, needing a fact, and one it cannot take from here (spec A9)", async () => {
      await connect(orgId, "amazon");
      await connect(orgId, "flipkart");
      const ready = await make({ facts: { colour } });
      const needing = await make();
      const family = await prisma.productFamily.create({ data: { orgId, name: `${stamp} bulk family`, productType: typeKey, variantAxis: [] }, select: { id: true } });
      familyIds.push(family.id);
      const member = await make({ facts: { colour }, familyId: family.id });

      const preview = await places.bulkPreview(orgId, [ready, needing, member]);
      expect(preview.products).toBe(3);
      expect(preview.marketplaces.find((m) => m.channel === "amazon")).toMatchObject({ ready: 1, needs: 1, unavailable: 1, locked: false });
      expect(preview.marketplaces.find((m) => m.channel === "flipkart")).toMatchObject({ ready: 0, unavailable: 3 });
      await disconnect(orgId);
    });

    it("carries only the marketplaces READY for each product, and reads nothing for a shop with none connected", async () => {
      await connect(orgId, "amazon");
      const ready = await make({ facts: { colour } });
      const needing = await make();
      expect(await places.keepReady(orgId, [ready, needing], ["amazon"])).toEqual([
        { productId: ready, kept: ["amazon"], dropped: [] },
        { productId: needing, kept: [], dropped: [{ channel: "amazon", reason: "needs" }] },
      ]);
      expect(await places.keepReady(orgId, [ready], [])).toEqual([]);
      await disconnect(orgId);
      expect((await places.bulkPreview(orgId, [ready])).marketplaces).toEqual([]);
      expect((await places.keepReady(orgId, [ready], ["amazon"]))[0].dropped).toEqual([{ channel: "amazon", reason: "reconnect" }]);
    });

    it("shows a shop without the Channels plan every marketplace locked, never hidden, and starts none (Q3)", async () => {
      await connect(lockedOrgId, "amazon");
      const mine = await make({ org: lockedOrgId, facts: { colour } });
      expect((await places.bulkPreview(lockedOrgId, [mine])).marketplaces[0]).toMatchObject({ channel: "amazon", locked: true, ready: 0 });
      expect((await places.keepReady(lockedOrgId, [mine], ["amazon"]))[0]).toEqual({ productId: mine, kept: [], dropped: [{ channel: "amazon", reason: "locked" }] });
      await disconnect(lockedOrgId);
    });

    it("refuses another shop's product on the preview", async () => {
      const theirs = await make({ org: otherOrgId, facts: { colour } });
      await expect(places.bulkPreview(orgId, [theirs])).rejects.toThrow(/Product/);
    });

    it("a bulk sale carries each product's own kept list: one job for the ready one, none for the other (spec A9, D5)", async () => {
      const { saleService } = await import("@server/listing/bulk/sale.service");
      const { ensureFixtures: fixturesOf } = await import("../helpers/test-db");
      const f = await fixturesOf();
      await connect(orgId, "amazon");
      const batch = await prisma.listingBatch.create({ data: { orgId, state: "QUEUE" }, select: { id: true } });
      try {
        const sell = async (facts?: Record<string, unknown>) => {
          const id = await make({ facts, sale: false });
          await prisma.product.update({ where: { id }, data: { slug: `${stamp}-${Math.random().toString(36).slice(2, 8)}`, thumbnail: "/brand/bhendi-bazaar.png", weight: 0.4 } });
          await prisma.productMedia.create({ data: { productId: id, kind: "IMAGE", ref: "/brand/bhendi-bazaar.png", position: 0, isThumbnail: true } });
          await prisma.productStock.create({ data: { productId: id, orgAddressId: f.orgAddressId, quantity: 3 } });
          return id;
        };
        const [a, b] = [await sell({ colour }), await sell()];
        await prisma.listingBatchGroup.createMany({ data: [{ batchId: batch.id, position: 0, label: "a", productId: a, suggestion: "DONE" }, { batchId: batch.id, position: 1, label: "b", productId: b, suggestion: "DONE" }] });
        const seen = await prisma.product.findMany({ where: { id: { in: [a, b] } }, select: { id: true, version: true } });
        const kept = new Map((await places.keepReady(orgId, [a, b], ["amazon"])).map((row) => [row.productId, row]));
        const result = await saleService.putOnSale(orgId, f.userId, batch.id, seen.map((p) => ({ productId: p.id, seenVersion: p.version })), undefined, kept);
        expect(result.onSale).toBe(2);
        expect(await jobCount(a)).toBe(1);
        expect(await jobCount(b)).toBe(0);
        expect(result.products.find((p) => p.productId === a)).toMatchObject({ status: "onSale", channels: { kept: ["amazon"] } });
      } finally {
        await prisma.listingBatch.deleteMany({ where: { id: batch.id } });
        const queue = await import("@server/shared/jobs/jobs.config");
        await prisma.$executeRawUnsafe(`DELETE FROM ${queue.JOBS_SCHEMA}.job WHERE name = $1 AND data->>'type' = 'channels.start-listings' AND data->'payload'->>'orgId' = $2`, queue.JOBS_QUEUE, orgId);
        await disconnect(orgId);
      }
    });

    it("the chat's send starts the one marketplace for a product on sale, tells a draft nothing was sent, and reports one that cannot take it (D6)", async () => {
      await connect(orgId, "amazon");
      const live = await make({ facts: { colour }, sale: true });
      const draft = await make({ facts: { colour } });
      try {
        expect(await places.sendAfterSave(orgId, live, "amazon")).toEqual({ sent: { productId: live, kept: ["amazon"], dropped: [] }, sendFailed: false });
        expect(await jobCount(live)).toBe(1);
        expect(await places.sendAfterSave(orgId, draft, "amazon")).toEqual({ sent: null, sendFailed: false });
        expect(await jobCount(draft)).toBe(0);
        await disconnect(orgId);
        expect((await places.sendAfterSave(orgId, live, "amazon")).sent).toMatchObject({ kept: [], dropped: [{ channel: "amazon", reason: "reconnect" }] });
        expect(await places.sendAfterSave(orgId, "no-such-product", "amazon")).toEqual({ sent: null, sendFailed: true });
      } finally {
        const queue = await import("@server/shared/jobs/jobs.config");
        await prisma.$executeRawUnsafe(`DELETE FROM ${queue.JOBS_SCHEMA}.job WHERE name = $1 AND data->>'type' = 'channels.start-listings' AND data->'payload'->>'orgId' = $2`, queue.JOBS_QUEUE, orgId);
      }
    });

    it("maps a marketplace's refusal to the fact that answers it, and to none for a brand (D6)", async () => {
      const conn = await connect(orgId, "amazon");
      const id = await make({ facts: { colour }, sale: true });
      await prisma.platformListing.create({ data: { orgId, channel: "amazon", connectionId: conn.id, productId: id, createMode: "new", marketplaceType: node, sku: `${stamp}-ref`, overrides: {}, publishState: "attention", issues: [
        { code: "90220", severity: "error", message: "Colour is missing.", field: null, attribute: "color" },
        { code: "8541", severity: "error", message: "Brand needs approval.", field: null, attribute: "brand", need: "brand" },
      ] } });
      expect(await places.refusal(orgId, id, "amazon")).toEqual({ channel: "amazon", label: "Amazon", issues: [{ message: "Colour is missing.", fact: "colour" }, { message: "Brand needs approval.", fact: null }] });
      await prisma.platformListing.deleteMany({ where: { productId: id } });
      await expect(places.refusal(orgId, id, "amazon")).rejects.toThrow(/Listing/);
      await disconnect(orgId);
    });
  });
});
