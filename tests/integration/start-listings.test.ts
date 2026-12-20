/**
 * Put on sale carries the marketplaces ticked (sale-preview D2, D3, U2): the sale and the start-listings job commit
 * together, the job makes and sends each listing on its own, and a marketplace's refusal never touches the product. The
 * marketplace is a stub that records what it is sent; nothing real is called.
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const fake = vi.hoisted(() => ({ created: [] as Array<{ sku: string; preview: boolean; mode: string }>, refuse: false, down: false, pages: [] as Array<{ externalId: string; title: string; imageUrl: null; matchedBy: "barcode" }> }));

vi.mock("@server/channels/providers", async () => {
  const { AMAZON_LISTING_RULES, amazonTheirsFromRead } = await import("@server/channels/providers/amazon/amazon.publish");
  const { FLIPKART_LISTING_RULES, flipkartTheirsFromRead } = await import("@server/channels/providers/flipkart/flipkart.publish");
  const { MarketplaceUnavailableError } = await import("@server/channels/providers/marketplace-provider");
  const common = {
    publishListing: async () => ({ accepted: [], issues: [], decidesLater: true }),
    listingStatus: async () => ({ found: true, live: true, issues: [], showing: { title: null, mainImageUrl: null } }),
    findPages: async () => fake.pages,
    variationThemes: async () => [],
    createListing: async (_t: unknown, _a: unknown, input: { sku: string; mode: string }, options: { preview: boolean }) => {
      if (fake.down) throw new MarketplaceUnavailableError(503);
      fake.created.push({ sku: input.sku, preview: options.preview, mode: input.mode });
      if (fake.refuse) return { accepted: [], issues: [{ code: "8541", message: "Brand needs approval.", severity: "error", field: null }], decidesLater: false };
      return { accepted: ["title"], issues: [], decidesLater: true };
    },
  };
  const providers = {
    amazon: { ...common, listingRules: AMAZON_LISTING_RULES, theirsFromRead: amazonTheirsFromRead },
    flipkart: { ...common, listingRules: FLIPKART_LISTING_RULES, theirsFromRead: flipkartTheirsFromRead },
  };
  return { providerFor: (channel: "amazon" | "flipkart") => providers[channel] };
});
vi.mock("@server/content/renditions.service", () => ({
  renditionUrl: async (_org: string, assetId: string, surface: string) => `https://cdn.test/${assetId}.${surface}.jpg`,
}));

describe.skipIf(!isDisposableDb)("put on sale starts the marketplaces (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let products: typeof import("@server/catalog/admin.product.service").productsService;
  let team: typeof import("@server/catalog/product-team.service").productTeamService;
  let jobs: typeof import("@server/channels/channels.jobs");
  let publish: typeof import("@server/channels/listing-publish.service").listingPublishService;
  let places: typeof import("@server/channels/sell-places.service").sellPlacesService;
  let queue: { JOBS_QUEUE: string; JOBS_SCHEMA: string };
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  let lockedOrgId: string;
  let adminId: string;
  const stamp = `sl-${Date.now().toString(36)}`;
  const typeKey = `${stamp}-type`;
  const flatKey = `${stamp}-flat`;
  const ids: string[] = [];
  const me = () => ({ userId: fixtures.userId, team: false });
  const PHOTO = "https://placehold.co/600x600";

  const connect = (orgId: string, channel: "amazon" | "flipkart", state = "CONNECTED") =>
    prisma.channelConnection.upsert({
      where: { orgId_channel: { orgId, channel } },
      create: { orgId, channel, state, externalAccountId: `${channel}-${stamp}-${orgId}`, refreshToken: "sealed-test", accessToken: "sealed-test", accessTokenExpiresAt: new Date(Date.now() + 3_600_000) },
      update: { state },
      select: { id: true },
    });

  /** A draft that holds the sale minimum, of the test's mapped type, in the fixture shop unless another is named. */
  async function ready(over: { orgId?: string; type?: string; familyId?: string } = {}) {
    const orgId = over.orgId ?? fixtures.orgId;
    const address = orgId === fixtures.orgId ? fixtures.orgAddressId : (await prisma.orgAddress.findFirstOrThrow({ where: { orgId }, select: { id: true } })).id;
    const made = await products.createDraft(orgId, { name: `${stamp} item ${ids.length}`, description: "Soft nida.", price: 899, categoryId: fixtures.categoryId, weight: 0.4, media: [{ kind: "IMAGE", ref: PHOTO, isThumbnail: true }], stockLocations: [{ orgAddressId: address, quantity: 3 }] } as never, me());
    ids.push(made.id);
    await prisma.product.update({ where: { id: made.id }, data: { productType: over.type ?? typeKey, familyId: over.familyId ?? null } });
    return made;
  }
  const jobsFor = async (productId: string, type: string) =>
    prisma.$queryRawUnsafe<{ payload: { orgId: string; productId: string; channels: string[] }; retryLimit: number }[]>(
      `SELECT data->'payload' AS payload, retry_limit AS "retryLimit" FROM ${queue.JOBS_SCHEMA}.job WHERE name = $1 AND data->>'type' = $2 AND (data->'payload'->>'productId' = $3 OR data->'payload'->>'listingId' IS NOT NULL)`,
      queue.JOBS_QUEUE, type, productId,
    );
  const publishJobsFor = async (listingId: string) =>
    Number((await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*)::bigint AS n FROM ${queue.JOBS_SCHEMA}.job WHERE name = $1 AND data->>'type' = 'channels.publish-listing' AND data->'payload'->>'listingId' = $2`, queue.JOBS_QUEUE, listingId))[0].n);
  const listingOf = (productId: string, channel = "amazon") => prisma.platformListing.findFirst({ where: { productId, channel } });
  const sale = (id: string) => prisma.product.findUniqueOrThrow({ where: { id }, select: { putOnSaleAt: true, slug: true, version: true } });
  const runJob = (orgId: string, productId: string, channels: string[]) => jobs.startListingsJob.handler({ jobId: `t-${Math.random()}`, payload: { orgId, productId, channels } });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ productsService: products } = await import("@server/catalog/admin.product.service"));
    ({ productTeamService: team } = await import("@server/catalog/product-team.service"));
    ({ listingPublishService: publish } = await import("@server/channels/listing-publish.service"));
    ({ sellPlacesService: places } = await import("@server/channels/sell-places.service"));
    jobs = await import("@server/channels/channels.jobs");
    queue = await import("@server/shared/jobs/jobs.config");
    fixtures = await ensureFixtures();
    adminId = (await prisma.user.upsert({ where: { email: "start-listings-admin@fixtures.test" }, update: {}, create: { name: "Asma Admin", email: "start-listings-admin@fixtures.test" }, select: { id: true } })).id;

    for (const key of [typeKey, flatKey]) await prisma.productType.create({ data: { key, label: key, facts: [], measures: [], variantAxis: [], kinds: [], factLabels: {}, labelFrom: [] } });
    await prisma.channelCategoryMap.create({ data: { channel: "amazon", productType: typeKey, theirCategory: "SCARF", fit: "EXACT", checkedOn: new Date(), publishes: true } });
    lockedOrgId = (await prisma.org.create({ data: { code: `${stamp}-LOCK`.toUpperCase(), handle: `${stamp}-lock`, name: "No plan shop", email: `${stamp}@example.invalid`, profile: { create: {} }, listingDefaults: { create: {} } }, select: { id: true } })).id;
    await prisma.orgAddress.create({ data: { org: { connect: { id: lockedOrgId } }, address: { create: { addressLine1: "1 Lock Road", city: "Mumbai", state: "Maharashtra", pincode: "400001" } }, name: "Lock", contactName: "L", contactPhone: "9999999999", isActive: true } });
    await prisma.platformListing.deleteMany({ where: { orgId: fixtures.orgId } });
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: [fixtures.orgId, lockedOrgId] } } });
    await connect(fixtures.orgId, "amazon");
  });
  beforeEach(async () => {
    fake.created.length = 0;
    fake.refuse = false;
    fake.down = false;
    fake.pages = [];
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.platformListing.deleteMany({ where: { orgId: { in: [fixtures.orgId, lockedOrgId] } } });
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: [fixtures.orgId, lockedOrgId] } } });
    await prisma.adminLog.deleteMany({ where: { resourceId: { in: ids } } });
    const owned = (await prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((p) => p.id);
    await prisma.promotionTarget.deleteMany({ where: { productId: { in: owned } } });
    await prisma.product.deleteMany({ where: { id: { in: ids } } });
    await prisma.orgAddress.deleteMany({ where: { orgId: lockedOrgId } });
    await prisma.org.deleteMany({ where: { id: lockedOrgId } });
    await prisma.channelCategoryMap.deleteMany({ where: { productType: { in: [typeKey, flatKey] } } });
    await prisma.productType.deleteMany({ where: { key: { in: [typeKey, flatKey] } } });
    await prisma.$executeRawUnsafe(`DELETE FROM ${queue.JOBS_SCHEMA}.job WHERE name = $1 AND data->>'type' IN ('channels.start-listings', 'channels.publish-listing') AND (data->'payload'->>'orgId' = ANY($2::text[]))`, queue.JOBS_QUEUE, [fixtures.orgId, lockedOrgId]);
  });

  it("Put on sale with no channels enqueues nothing for a marketplace (spec A5)", async () => {
    const made = await ready();
    const result = await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    expect(result.status).toBe("onSale");
    expect(await jobsFor(made.id, "channels.start-listings")).toEqual([]);
  });

  it("with Amazon kept, the sale and one start-listings job commit together (spec A6, D2)", async () => {
    const made = await ready();
    const result = await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version, startListings: ["amazon"] }, me());
    expect(result.status).toBe("onSale");
    const queued = await jobsFor(made.id, "channels.start-listings");
    expect(queued).toHaveLength(1);
    expect(queued[0].payload).toEqual({ orgId: fixtures.orgId, productId: made.id, channels: ["amazon"] });
    expect(queued[0].retryLimit).toBeGreaterThan(0);
  });

  it("a refused sale queues no job, and a sale that cannot commit loses neither (spec A6, hld D2)", async () => {
    const bare = await products.createDraft(fixtures.orgId, { name: `${stamp} bare` } as never, me());
    ids.push(bare.id);
    const result = await products.putOnSale(bare.id, fixtures.orgId, { seenVersion: bare.version, startListings: ["amazon"] }, me());
    expect(result.status).toBe("missing");
    expect(await jobsFor(bare.id, "channels.start-listings")).toEqual([]);
    // A stale version aborts the transaction: neither the sale nor its job exists.
    const made = await ready();
    await expect(products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version + 7, startListings: ["amazon"] }, me())).rejects.toThrow(/another device|on sale|changed/i);
    expect((await sale(made.id)).putOnSaleAt).toBeNull();
    expect(await jobsFor(made.id, "channels.start-listings")).toEqual([]);
  });

  it("a sale that fails after the job was written takes the job with it (spec A6, ADR-0038)", async () => {
    const { mediaAssetRepository } = await import("@server/catalog/media-asset.repository");
    const made = await ready();
    const spy = vi.spyOn(mediaAssetRepository, "addTag").mockRejectedValueOnce(new Error("tag write failed"));
    try {
      await expect(products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version, startListings: ["amazon"] }, me())).rejects.toThrow("tag write failed");
    } finally {
      spy.mockRestore();
    }
    expect((await sale(made.id)).putOnSaleAt).toBeNull();
    expect(await jobsFor(made.id, "channels.start-listings")).toEqual([]);
  });

  it("the team's Put on sale carries the same list and records its entry (spec A6, D2)", async () => {
    const made = await ready();
    const result = await team.putOnSale(made.id, { seenVersion: made.version, startListings: ["amazon"], reason: "Asked on the phone" }, adminId);
    expect(result.status).toBe("onSale");
    expect(await jobsFor(made.id, "channels.start-listings")).toHaveLength(1);
  });

  it("the job makes one listing draft and one publish job, and never writes the product (spec A6, H1)", async () => {
    const made = await ready();
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version, startListings: ["amazon"] }, me());
    const before = await sale(made.id);
    await runJob(fixtures.orgId, made.id, ["amazon"]);
    const row = await listingOf(made.id);
    expect(row).toMatchObject({ publishState: "sent", createMode: "choose", marketplaceType: "SCARF" });
    expect(await publishJobsFor(row!.id)).toBe(1);
    expect(await sale(made.id)).toEqual(before);
    expect(fake.created).toEqual([]);
  });

  it("a redelivery of the whole job sends nothing twice, and one after the draft but before the claim still sends (H2)", async () => {
    const made = await ready();
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version, startListings: ["amazon"] }, me());
    await runJob(fixtures.orgId, made.id, ["amazon"]);
    const row = (await listingOf(made.id))!;
    await runJob(fixtures.orgId, made.id, ["amazon"]);
    expect(await prisma.platformListing.count({ where: { productId: made.id } })).toBe(1);
    expect(await publishJobsFor(row.id)).toBe(1);

    const second = await ready();
    await products.putOnSale(second.id, fixtures.orgId, { seenVersion: second.version, startListings: ["amazon"] }, me());
    const { listingCreateService } = await import("@server/channels/listing-create.service");
    await listingCreateService.startForSale(fixtures.orgId, second.id, "amazon");
    const draft = (await listingOf(second.id))!;
    expect(draft.publishState).toBe("idle");
    await runJob(fixtures.orgId, second.id, ["amazon"]);
    expect(await publishJobsFor(draft.id)).toBe(1);
    expect((await listingOf(second.id))!.id).toBe(draft.id);
  });

  it("a draft left from an earlier Put on Amazon is sent, and a row already sent is left alone (H2)", async () => {
    const made = await ready();
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version, startListings: ["amazon"] }, me());
    const connection = (await prisma.channelConnection.findFirstOrThrow({ where: { orgId: fixtures.orgId, channel: "amazon" }, select: { id: true } })).id;
    const left = await prisma.platformListing.create({ data: { orgId: fixtures.orgId, channel: "amazon", connectionId: connection, productId: made.id, createMode: "new", marketplaceType: "SCARF", sku: `${stamp}-left`, overrides: {} } });
    await runJob(fixtures.orgId, made.id, ["amazon"]);
    expect(await publishJobsFor(left.id)).toBe(1);
    const claimed = await prisma.platformListing.findUniqueOrThrow({ where: { id: left.id } });
    expect(claimed.publishState).toBe("sent");
    await runJob(fixtures.orgId, made.id, ["amazon"]);
    expect(await publishJobsFor(left.id)).toBe(1);
  });

  it("a row already sent, or being checked, is left alone and sent no second time (H2)", async () => {
    const made = await ready();
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version, startListings: ["amazon"] }, me());
    const connection = (await prisma.channelConnection.findFirstOrThrow({ where: { orgId: fixtures.orgId, channel: "amazon" }, select: { id: true } })).id;
    const row = await prisma.platformListing.create({ data: { orgId: fixtures.orgId, channel: "amazon", connectionId: connection, productId: made.id, createMode: "new", marketplaceType: "SCARF", sku: `${stamp}-busy`, overrides: {}, publishState: "checking", sent: { title: "x" }, sentAt: new Date() } });
    const { listingCreateService } = await import("@server/channels/listing-create.service");
    expect(await listingCreateService.startForSale(fixtures.orgId, made.id, "amazon")).toEqual({ state: "already" });
    await runJob(fixtures.orgId, made.id, ["amazon"]);
    expect(await publishJobsFor(row.id)).toBe(0);
    expect((await prisma.platformListing.findUniqueOrThrow({ where: { id: row.id } })).publishState).toBe("checking");
  });

  it("a product already on the marketplace is not started again (D3)", async () => {
    const made = await ready();
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version, startListings: ["amazon"] }, me());
    const connection = (await prisma.channelConnection.findFirstOrThrow({ where: { orgId: fixtures.orgId, channel: "amazon" }, select: { id: true } })).id;
    await prisma.channelListing.create({ data: { connectionId: connection, orgId: fixtures.orgId, channel: "amazon", sku: `${stamp}-mirror`, skuKey: `${stamp}-mirror`, externalId: `X${stamp}`, productId: made.id, linkSource: "SKU", linkedAt: new Date(), lastSeenAt: new Date() } });
    try {
      await runJob(fixtures.orgId, made.id, ["amazon"]);
      expect(await prisma.platformListing.count({ where: { productId: made.id } })).toBe(0);
    } finally {
      await prisma.channelListing.deleteMany({ where: { productId: made.id } });
    }
  });

  it("a channel that throws does not stop the next, and the fault is still raised for the queue (H6)", async () => {
    const { listingCreateService } = await import("@server/channels/listing-create.service");
    const made = await ready();
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version, startListings: ["flipkart", "amazon"] }, me());
    await connect(fixtures.orgId, "flipkart");
    const real = listingCreateService.startForSale.bind(listingCreateService);
    const spy = vi.spyOn(listingCreateService, "startForSale").mockImplementation(async (org, product, channel) => {
      if (channel === "flipkart") throw new Error("socket hang up");
      return await real(org, product, channel);
    });
    try {
      await expect(runJob(fixtures.orgId, made.id, ["flipkart", "amazon"])).rejects.toThrow("socket hang up");
    } finally {
      spy.mockRestore();
      await prisma.channelConnection.deleteMany({ where: { orgId: fixtures.orgId, channel: "flipkart" } });
    }
    expect(await listingOf(made.id, "amazon")).toMatchObject({ publishState: "sent" });
    expect((await sale(made.id)).putOnSaleAt).not.toBeNull();
  });

  it("a channel that cannot take the product now is refused and logged, never thrown, and the others go on (H4, H5)", async () => {
    const family = await prisma.productFamily.create({ data: { orgId: fixtures.orgId, name: `${stamp} family`, productType: typeKey, variantAxis: [] }, select: { id: true } });
    const member = await ready({ familyId: family.id });
    const bare = await ready({ type: flatKey });
    const fine = await ready();
    try {
      for (const made of [member, bare, fine]) await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
      await connect(fixtures.orgId, "flipkart");
      for (const made of [member, bare]) {
        await expect(runJob(fixtures.orgId, made.id, ["amazon", "flipkart"])).resolves.toBeUndefined();
        expect(await prisma.platformListing.count({ where: { productId: made.id } })).toBe(0);
      }
      await expect(runJob(fixtures.orgId, fine.id, ["flipkart", "amazon"])).resolves.toBeUndefined();
      expect(await prisma.platformListing.count({ where: { productId: fine.id, channel: "flipkart" } })).toBe(0);
      expect(await listingOf(fine.id)).toMatchObject({ publishState: "sent" });
    } finally {
      await prisma.platformListing.deleteMany({ where: { productId: { in: [member.id, bare.id, fine.id] } } });
      await prisma.channelConnection.deleteMany({ where: { orgId: fixtures.orgId, channel: "flipkart" } });
      await prisma.product.updateMany({ where: { id: member.id }, data: { familyId: null } });
      await prisma.productFamily.delete({ where: { id: family.id } });
    }
  });

  it("a shop that lost Channels after queueing ends with a skip and makes nothing (Gates)", async () => {
    const { startListingsService } = await import("@server/channels/start-listings.service");
    const run = vi.spyOn(startListingsService, "run");
    await connect(lockedOrgId, "amazon");
    const made = await ready({ orgId: lockedOrgId });
    await products.putOnSale(made.id, lockedOrgId, { seenVersion: made.version, startListings: ["amazon"] }, me());
    try {
      await expect(runJob(lockedOrgId, made.id, ["amazon"])).resolves.toBeUndefined();
      expect(run).not.toHaveBeenCalled();
    } finally {
      run.mockRestore();
    }
    expect(await prisma.platformListing.count({ where: { productId: made.id } })).toBe(0);
  });

  it("the marketplace refuses and the product stays on sale, the reason on the listing (spec A6, H1)", async () => {
    fake.refuse = true;
    const made = await ready();
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version, startListings: ["amazon"] }, me());
    await runJob(fixtures.orgId, made.id, ["amazon"]);
    const listing = (await listingOf(made.id))!;
    await publish.send(listing.id);
    const after = await prisma.platformListing.findUniqueOrThrow({ where: { id: listing.id } });
    expect(after.publishState).toBe("attention");
    expect(JSON.stringify(after.issues)).toContain("Brand needs approval.");
    expect(fake.created.every((c) => c.preview)).toBe(true);
    expect((await sale(made.id)).putOnSaleAt).not.toBeNull();
  });

  const complaintJobs = async (productId: string) =>
    Number((await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*)::bigint AS n FROM ${queue.JOBS_SCHEMA}.job WHERE name = $1 AND data->>'type' = 'requests.listing-complaints' AND data->'payload'->'complaints' @> $2::jsonb`, queue.JOBS_QUEUE, JSON.stringify([{ productId }])))[0].n);
  const start = async (over?: Parameters<typeof ready>[0]) => {
    const made = await ready(over);
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version, startListings: ["amazon"] }, me());
    return made;
  };

  it("a started listing is made CHOOSE, and the send finding no page makes a new one with its check-only preview first (spec A8, Q9)", async () => {
    const made = await start();
    await runJob(fixtures.orgId, made.id, ["amazon"]);
    const row = (await listingOf(made.id))!;
    expect(row.createMode).toBe("choose");
    await publish.send(row.id);
    const after = (await listingOf(made.id))!;
    expect(after.createMode).toBe("new");
    expect(after.publishState).toBe("checking");
    expect(fake.created.map((c) => [c.preview, c.mode])).toEqual([[true, "new"], [false, "new"]]);
  });

  it("pages like the product refuse pages_found: no ticket, nothing created, read as choose a page (spec A8, Q9, H3)", async () => {
    fake.pages = [{ externalId: "B0TESTPAGE", title: "Nida abaya", imageUrl: null, matchedBy: "barcode" }];
    const made = await start();
    await runJob(fixtures.orgId, made.id, ["amazon"]);
    const row = (await listingOf(made.id))!;
    await publish.send(row.id);
    const after = (await listingOf(made.id))!;
    expect(after).toMatchObject({ createMode: "choose", publishState: "attention", sent: null });
    expect(JSON.stringify(after.issues)).toContain("pages_found");
    expect(fake.created).toEqual([]);
    expect(await complaintJobs(made.id)).toBe(0);
    const [place] = (await places.forProduct(fixtures.orgId, made.id)).marketplaces;
    expect(place.status?.status).toBe("choose_page");
    // It is a state, not a complaint: the screen's banner and requests never see it.
    const { platformListingService } = await import("@server/channels/platform-listing.service");
    const screen = await platformListingService.screen(fixtures.orgId, made.id, "amazon");
    expect(screen.issues).toEqual([]);
    expect(screen.otherIssues).toEqual([]);
    expect(screen.status.status).toBe("choose_page");
  });

  it("choosing a page then sends as an offer, and choosing a new page sends as new (spec A8, Q9)", async () => {
    fake.pages = [{ externalId: "B0TESTPAGE", title: "Nida abaya", imageUrl: null, matchedBy: "barcode" }];
    const { listingCreateService } = await import("@server/channels/listing-create.service");
    const made = await start();
    await runJob(fixtures.orgId, made.id, ["amazon"]);
    const row = (await listingOf(made.id))!;
    await publish.send(row.id);
    await listingCreateService.startDraft(fixtures.orgId, made.id, "amazon", { mode: "offer", targetExternalId: "B0TESTPAGE" });
    await publish.publishProducts(fixtures.orgId, "amazon", [made.id]);
    await publish.send(row.id);
    expect(fake.created.map((c) => [c.preview, c.mode])).toEqual([[false, "offer"]]);
    expect((await listingOf(made.id))!.publishState).toBe("checking");
  });

  it("settling CHOOSE never overwrites a page the shop chose first (spec A8, Q9)", async () => {
    const { platformListingRepository } = await import("@server/channels/platform-listing.repository");
    const made = await start();
    await runJob(fixtures.orgId, made.id, ["amazon"]);
    const row = (await listingOf(made.id))!;
    await prisma.platformListing.update({ where: { id: row.id }, data: { createMode: "offer", targetExternalId: "B0TESTPAGE" } });
    expect(await platformListingRepository.setCreateMode(row.id, "new", "choose")).toBe(false);
    expect((await listingOf(made.id))!.createMode).toBe("offer");
  });

  it("the marketplace's refusal counts as a Home line for the shop and a choose-a-page one apart, never both (spec A12, Q10)", async () => {
    const { listingProblemsService } = await import("@server/channels/listing-problems.service");
    // Earlier tests leave their listings; this one counts from nothing.
    await prisma.platformListing.deleteMany({ where: { orgId: fixtures.orgId } });
    expect(await listingProblemsService.starts(fixtures.orgId)).toBeNull();
    fake.refuse = true;
    const refused = await start();
    await runJob(fixtures.orgId, refused.id, ["amazon"]);
    await publish.send((await listingOf(refused.id))!.id);
    expect(await listingProblemsService.starts(fixtures.orgId)).toEqual({ refused: [{ channel: "amazon", label: "Amazon", count: 1 }], choosePage: [] });
    expect(await complaintJobs(refused.id)).toBe(1);
    fake.refuse = false;
    fake.pages = [{ externalId: "B0TESTPAGE", title: "Nida abaya", imageUrl: null, matchedBy: "barcode" }];
    const asking = await start();
    await runJob(fixtures.orgId, asking.id, ["amazon"]);
    await publish.send((await listingOf(asking.id))!.id);
    expect(await listingProblemsService.starts(fixtures.orgId)).toEqual({ refused: [{ channel: "amazon", label: "Amazon", count: 1 }], choosePage: [{ channel: "amazon", label: "Amazon", count: 1 }] });
    // A refused change on a listing already on the marketplace is the daily look's line, not this one.
    const live = await ready();
    const connection = (await prisma.channelConnection.findFirstOrThrow({ where: { orgId: fixtures.orgId, channel: "amazon" }, select: { id: true } })).id;
    const mirror = await prisma.channelListing.create({ data: { connectionId: connection, orgId: fixtures.orgId, channel: "amazon", sku: `${stamp}-live`, skuKey: `${stamp}-live`, externalId: `L${stamp}`, productId: live.id, linkSource: "SKU", linkedAt: new Date(), lastSeenAt: new Date() } });
    await prisma.platformListing.create({ data: { orgId: fixtures.orgId, channel: "amazon", connectionId: connection, productId: live.id, channelListingId: mirror.id, createMode: "new", marketplaceType: "SCARF", sku: `${stamp}-live`, overrides: {}, publishState: "attention", issues: [{ code: "8541", severity: "error", message: "x", field: null }] } });
    try {
      expect(await listingProblemsService.starts(fixtures.orgId)).toEqual({ refused: [{ channel: "amazon", label: "Amazon", count: 1 }], choosePage: [{ channel: "amazon", label: "Amazon", count: 1 }] });
    } finally {
      await prisma.platformListing.deleteMany({ where: { productId: live.id } });
      await prisma.channelListing.deleteMany({ where: { productId: live.id } });
    }
    // A shop's other listing, never sent, and another shop's refusal are not counted.
    expect(await listingProblemsService.starts(lockedOrgId)).toBeNull();
  });

  it("adding Amazon to a product on sale starts its listing in one job; the product is not written (spec A8, D4)", async () => {
    const made = await ready();
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    const before = await sale(made.id);
    const answer = await places.add(fixtures.orgId, made.id, ["amazon"]);
    expect(answer).toEqual({ productId: made.id, kept: ["amazon"], dropped: [] });
    const queued = await jobsFor(made.id, "channels.start-listings");
    expect(queued).toHaveLength(1);
    expect(queued[0].payload).toEqual({ orgId: fixtures.orgId, productId: made.id, channels: ["amazon"] });
    await runJob(fixtures.orgId, made.id, ["amazon"]);
    expect(await listingOf(made.id)).toMatchObject({ publishState: "sent", createMode: "choose" });
    expect(await sale(made.id)).toEqual(before);
  });

  it("adding on a draft or another shop's product is refused, and a hard reason is dropped with nothing queued (spec A8, H4)", async () => {
    const draft = await ready();
    await expect(places.add(fixtures.orgId, draft.id, ["amazon"])).rejects.toThrow("Put it on sale first");
    await expect(places.add(lockedOrgId, draft.id, ["amazon"])).rejects.toThrow("Product");
    const flat = await ready({ type: flatKey });
    await products.putOnSale(flat.id, fixtures.orgId, { seenVersion: flat.version }, me());
    expect(await places.add(fixtures.orgId, flat.id, ["amazon"])).toEqual({ productId: flat.id, kept: [], dropped: [{ channel: "amazon", reason: "no_category" }] });
    expect(await jobsFor(flat.id, "channels.start-listings")).toEqual([]);
    expect(await jobsFor(draft.id, "channels.start-listings")).toEqual([]);
  });

  it("keep drops a hard reason and reports it, so the route hands catalog only what can start (H4)", async () => {
    const made = await ready({ type: flatKey });
    expect(await places.keep(fixtures.orgId, [made.id], ["amazon", "flipkart"])).toEqual([{ productId: made.id, kept: [], dropped: [{ channel: "amazon", reason: "no_category" }, { channel: "flipkart", reason: "reconnect" }] }]);
  });
});
