/**
 * The one spend guard against the real schema (ai-listing-assist trd D9, D13; ADR-0089 D5): its
 * refusals in order with their reasons, each call counted once, one shop's parallel calls held to
 * its budget by the lock, and image enhancement paused by the platform's month and the ceiling.
 * Platform sums are read in a month nobody else writes in (2031), so other suites cannot move them.
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { isDisposableDb, ensureFixtures } from "../helpers/test-db";

vi.mock("@server/catalog/object-store", () => ({
  headObject: vi.fn(),
  getObject: vi.fn(),
  putObject: vi.fn(),
  deleteObject: vi.fn(),
  presignUpload: vi.fn(),
  publicUrlFor: (key: string) => `https://media.test/${key}`,
  pathnameFor: (url: string) => url.replace("https://media.test/", ""),
  isOwnObjectUrl: (url: string) => url.startsWith("https://media.test/"),
}));

/** 15 March 2031, noon IST; its month ends at 00:00 IST on 1 April. */
const AT = new Date("2031-03-15T06:30:00Z");
const APRIL_IST = "2031-03-31T18:30:00.000Z";
const LIMIT_VARS = ["AI_LISTING_ENABLED", "SHOP_MONTHLY_PAISE", "LISTING_MONTHLY_PAISE", "IMAGE_MONTHLY_PAISE", "AI_CEILING_PAISE"];

describe.skipIf(!isDisposableDb)("the AI spend guard (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let guard: typeof import("@server/content/writing/spend-guard");
  let enhancements: typeof import("@server/content/enhancement.service").enhancementService;
  const stamp = Date.now().toString(36);
  const shopA = `guard-a-${stamp}`;
  const shopB = `guard-b-${stamp}`;
  const saved = Object.fromEntries(LIMIT_VARS.map((name) => [name, process.env[name]]));
  let orgId: string;
  let userId: string;
  let assetId: string;
  let sourceRef: string;
  let seq = 0;

  /** A Writing row in the test month, as the port would leave it. */
  const writing = (org: string, reservedPaise: number, costPaise: number | null, createdAt = AT) =>
    prisma.writing.create({
      data: {
        idempotencyKey: `${org}:${++seq}`,
        purpose: "listing_suggest",
        orgId: org,
        subjectKey: `product:${stamp}`,
        attempt: seq,
        tier: "standard",
        promptVersion: "test",
        reservedPaise,
        costPaise,
        createdAt,
      },
    });
  const imageRun = (costPaise: number, createdAt = AT) =>
    prisma.enhancement.create({ data: { orgId, sourceAssetId: assetId, tool: "LIGHT", provider: "sharp", costPaise, createdAt } });
  const check = (org: string, kind: "writing" | "image", worstPaise: number, now = AT) =>
    prisma.$transaction(async (tx) => {
      await guard.lockShop(tx, org);
      await guard.assertWithin(tx, { orgId: org, kind, worstPaise, now });
    });
  const refusal = async (promise: Promise<unknown>) => {
    const error = await promise.then(() => null, (e: unknown) => e);
    expect(error).toBeInstanceOf(guard.SpendRefused);
    return error as InstanceType<typeof guard.SpendRefused>;
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    guard = await import("@server/content/writing/spend-guard");
    ({ enhancementService: enhancements } = await import("@server/content/enhancement.service"));
    const { mediaAssetRepository } = await import("@server/catalog/media-asset.repository");
    ({ orgId, userId } = await ensureFixtures());
    const objectKey = `${stamp}/guard.webp`;
    sourceRef = `https://media.test/${objectKey}`;
    assetId = (await mediaAssetRepository.createReady({ orgId, uploaderId: userId, ref: sourceRef, objectKey, mimeType: "image/webp", bytes: 1234, width: 1600, height: 1200 })).id;
  });

  afterEach(async () => {
    for (const name of LIMIT_VARS) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
    await prisma.writing.deleteMany({ where: { orgId: { in: [shopA, shopB, orgId] }, subjectKey: { startsWith: "product:" + stamp } } });
    await prisma.writing.deleteMany({ where: { createdAt: { gte: new Date("2031-01-01T00:00:00Z") } } });
    await prisma.enhancement.deleteMany({ where: { sourceAssetId: assetId } });
  });

  afterAll(async () => {
    await prisma.mediaAsset.deleteMany({ where: { id: assetId } });
  });

  it("refuses writing with the platform switch off before anything else (spec A11; trd D9 PLATFORM_OFF)", async () => {
    process.env.AI_LISTING_ENABLED = "off";
    process.env.SHOP_MONTHLY_PAISE = "0";
    const refused = await refusal(check(shopA, "writing", 1));
    expect(refused.reason).toBe(guard.SPEND_REFUSAL.PLATFORM_OFF);
    expect(refused.pausedUntil).toBeNull();
    // The switch is listing's: image enhancement does not ask it.
    await check(shopA, "image", 0);
  });

  it("counts each call once — its cost when settled, its reservation until then (trd D9 SHOP_MONEY)", async () => {
    await writing(shopA, 5_000, 100); // settled: counts 100, never 5,100
    await writing(shopA, 300, null); // in flight or UNKNOWN: counts 300
    await writing(shopA, 9_000, 9_000, new Date("2031-02-28T18:29:00Z")); // 23:59 IST on 28 Feb: last month
    await writing(shopB, 50_000, 50_000); // another shop's money is not this shop's
    process.env.SHOP_MONTHLY_PAISE = "402";
    await check(shopA, "writing", 2);
    const refused = await refusal(check(shopA, "writing", 3));
    expect(refused.reason).toBe(guard.SPEND_REFUSAL.SHOP_MONEY);
    expect(refused.pausedUntil?.toISOString()).toBe(APRIL_IST);
    process.env.SHOP_MONTHLY_PAISE = "400";
    expect((await refusal(check(shopA, "writing", 0))).reason).toBe(guard.SPEND_REFUSAL.SHOP_MONEY);
  });

  it("refuses at listing's month across shops, then at the ceiling over writing and images (spec A11; trd D9)", async () => {
    await writing(shopA, 1_000, 1_000);
    await writing(shopB, 2_000, null);
    await imageRun(4_000);
    process.env.LISTING_MONTHLY_PAISE = "3500";
    expect((await refusal(check(shopA, "writing", 600))).reason).toBe(guard.SPEND_REFUSAL.LISTING_MONTH);
    await check(shopA, "writing", 500);

    process.env.LISTING_MONTHLY_PAISE = "100000";
    process.env.AI_CEILING_PAISE = "7500";
    await check(shopA, "writing", 500);
    expect((await refusal(check(shopA, "writing", 501))).reason).toBe(guard.SPEND_REFUSAL.CEILING);
    expect((await refusal(check(shopA, "image", 501))).reason).toBe(guard.SPEND_REFUSAL.CEILING);
  });

  it("refuses in order — the shop's money, then listing's month, then the ceiling — when all three are reached (trd D9)", async () => {
    await writing(shopA, 1_000, 1_000);
    process.env.SHOP_MONTHLY_PAISE = "1000";
    process.env.LISTING_MONTHLY_PAISE = "1000";
    process.env.AI_CEILING_PAISE = "1000";
    expect((await refusal(check(shopA, "writing", 0))).reason).toBe(guard.SPEND_REFUSAL.SHOP_MONEY);
    process.env.SHOP_MONTHLY_PAISE = "100000";
    expect((await refusal(check(shopA, "writing", 0))).reason).toBe(guard.SPEND_REFUSAL.LISTING_MONTH);
    process.env.LISTING_MONTHLY_PAISE = "100000";
    expect((await refusal(check(shopA, "writing", 0))).reason).toBe(guard.SPEND_REFUSAL.CEILING);
  });

  it("refuses images at the platform's image month before the ceiling (spec A17; trd D13 IMAGE_MONTH)", async () => {
    await imageRun(3_000);
    process.env.IMAGE_MONTHLY_PAISE = "3000";
    process.env.AI_CEILING_PAISE = "0";
    const refused = await refusal(check(orgId, "image", 0));
    expect(refused.reason).toBe(guard.SPEND_REFUSAL.IMAGE_MONTH);
    expect(refused.pausedUntil?.toISOString()).toBe(APRIL_IST);
  });

  it("holds one shop's parallel calls to its budget (trd H5)", async () => {
    process.env.SHOP_MONTHLY_PAISE = "2500";
    const now = new Date();
    const prepared = (n: number) =>
      ({
        request: { orgId: shopA, purpose: "listing_suggest", subjectKey: `product:${stamp}`, attempt: n },
        idempotencyKey: `${shopA}:parallel:${n}`,
        tier: "standard",
        prompt: { version: "test" },
        models: [{ id: "gemini-3.8-flash" }],
        reservedPaise: 1_000,
        rateDay: new Date("2031-03-15T00:00:00Z"),
        at: now,
      }) as unknown as import("@server/content/writing/port").PreparedWriting;
    const results = await Promise.allSettled([1, 2, 3, 4, 5].map((n) => prisma.$transaction((tx) => guard.reserve(tx, prepared(n)))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    for (const r of results.filter((r): r is PromiseRejectedResult => r.status === "rejected")) {
      expect(r.reason.reason).toBe(guard.SPEND_REFUSAL.SHOP_MONEY);
    }
    expect(await prisma.writing.count({ where: { orgId: shopA, idempotencyKey: { contains: ":parallel:" } } })).toBe(2);
  });

  it("never refuses a replay of a call already reserved, even at the limit it filled (trd D12)", async () => {
    process.env.SHOP_MONTHLY_PAISE = "1000";
    const prepared = {
      request: { orgId: shopB, purpose: "listing_suggest", subjectKey: `product:${stamp}`, attempt: 1 },
      idempotencyKey: `${shopB}:replay:${stamp}`,
      tier: "standard",
      prompt: { version: "test" },
      models: [{ id: "gemini-3.8-flash" }],
      reservedPaise: 1_000,
      rateDay: new Date("2031-03-15T00:00:00Z"),
      at: new Date(),
    } as unknown as import("@server/content/writing/port").PreparedWriting;
    expect((await prisma.$transaction((tx) => guard.reserve(tx, prepared))).created).toBe(true);
    expect((await prisma.$transaction((tx) => guard.reserve(tx, prepared))).created).toBe(false);
  });

  it("lets only one of an image run and a text call for one shop past the ceiling at once (trd D9, D13)", async () => {
    await imageRun(1_000);
    process.env.AI_CEILING_PAISE = "2500";
    const text = prisma.$transaction(async (tx) => {
      await guard.lockShop(tx, orgId);
      await guard.assertWithin(tx, { orgId, kind: "writing", worstPaise: 1_000, now: AT });
      await tx.writing.create({
        data: { idempotencyKey: `${orgId}:race:${stamp}`, purpose: "listing_suggest", orgId, subjectKey: `product:${stamp}`, attempt: 1, tier: "standard", promptVersion: "test", reservedPaise: 1_000, createdAt: AT },
      });
    });
    const image = prisma.$transaction(async (tx) => {
      await enhancements.assertPlatformSpend(tx, orgId, AT, 1_000);
      await tx.enhancement.create({ data: { orgId, sourceAssetId: assetId, tool: "LIGHT", provider: "sharp", costPaise: 1_000, createdAt: AT } });
    });
    const results = await Promise.allSettled([text, image]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("pauses image enhancement at the ceiling, before the tap and at the run, with W7's words (spec A17; trd D13)", async () => {
    process.env.AI_CEILING_PAISE = "0";
    const usage = await enhancements.usage(orgId);
    expect(usage.pausedUntil).not.toBeNull();
    const before = await prisma.enhancement.count({ where: { sourceAssetId: assetId } });
    await expect(enhancements.request(orgId, userId, { tool: "LIGHT", sourceRef })).rejects.toThrow(
      /^Enhancement is paused until 1 [A-Z][a-z]+: the platform's monthly limit is reached\.$/,
    );
    expect(await prisma.enhancement.count({ where: { sourceAssetId: assetId } })).toBe(before);

    delete process.env.AI_CEILING_PAISE;
    process.env.IMAGE_MONTHLY_PAISE = "0";
    await expect(enhancements.request(orgId, userId, { tool: "LIGHT", sourceRef })).rejects.toThrow(/^Enhancement is paused until 1 /);
  });
});
