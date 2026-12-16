/**
 * subscriptions/feature-access against a real schema: an absent row is locked, the home brand holds
 * every feature with no row, and the admin's switch is stored, audited and read back (spec A1, A6; D3, D4, D12).
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { isDisposableDb, ensureFixtures } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("feature access (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let access: typeof import("@server/subscriptions/feature-access.service").featureAccessService;
  let FEATURE: typeof import("@server/subscriptions/feature-access.types").FEATURE;
  let FeatureLockedError: typeof import("@server/shared/domain-error").FeatureLockedError;

  const stamp = `fa${Date.now().toString(36)}`;
  let lockedOrg: string;
  let homeOrg: string;
  let adminId: string;
  const homeWas = process.env.HOME_BRAND_ORG_ID;

  const makeOrg = (suffix: string) =>
    prisma.org.create({
      data: { code: `${stamp}-${suffix}`, handle: `${stamp}-${suffix}`, name: `Feature ${suffix}`, email: `${stamp}-${suffix}@example.invalid` },
      select: { id: true },
    });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ featureAccessService: access } = await import("@server/subscriptions/feature-access.service"));
    ({ FEATURE } = await import("@server/subscriptions/feature-access.types"));
    ({ FeatureLockedError } = await import("@server/shared/domain-error"));
    ({ userId: adminId } = await ensureFixtures());
    lockedOrg = (await makeOrg("new")).id;
    homeOrg = (await makeOrg("home")).id;
    process.env.HOME_BRAND_ORG_ID = homeOrg;
  });

  afterAll(async () => {
    process.env.HOME_BRAND_ORG_ID = homeWas;
    await prisma.adminLog.deleteMany({ where: { resourceId: { in: [lockedOrg, homeOrg] } } });
    await prisma.org.deleteMany({ where: { id: { in: [lockedOrg, homeOrg] } } });
  });

  it("locks every feature of a shop with no rows, failing closed (spec A6, D3)", async () => {
    expect(await access.forOrg(lockedOrg)).toEqual({ channels: false, storefront: false, imageEnhancement: false, aiListing: false });
    await expect(access.assert(lockedOrg, FEATURE.CHANNELS)).rejects.toBeInstanceOf(FeatureLockedError);
  });

  it("holds every feature for the home brand with no row at all (spec A6, Q13)", async () => {
    expect(await prisma.orgFeature.count({ where: { orgId: homeOrg } })).toBe(0);
    expect(await access.forOrg(homeOrg)).toEqual({ channels: true, storefront: true, imageEnhancement: true, aiListing: true });
    expect((await access.allowedOrgs(FEATURE.STOREFRONT, [homeOrg, lockedOrg])).has(homeOrg)).toBe(true);
    await expect(access.set(adminId, homeOrg, FEATURE.CHANNELS, false)).rejects.toThrow(/home brand/);
  });

  it("stores the admin's switch, audits it, and reads it back on the next call (spec A1, D12, Q17)", async () => {
    const row = await access.set(adminId, lockedOrg, FEATURE.CHANNELS, true);
    expect(row).toMatchObject({ feature: FEATURE.CHANNELS, enabled: true });
    expect(await access.can(lockedOrg, FEATURE.CHANNELS)).toBe(true);
    expect(await access.can(lockedOrg, FEATURE.STOREFRONT)).toBe(false);

    await access.set(adminId, lockedOrg, FEATURE.CHANNELS, false);
    expect(await access.can(lockedOrg, FEATURE.CHANNELS)).toBe(false);

    const log = await prisma.adminLog.findMany({ where: { resourceId: lockedOrg }, select: { action: true }, orderBy: { createdAt: "asc" } });
    expect(log.map((l) => l.action)).toEqual(["feature.enabled", "feature.disabled"]);

    const plan = await access.planFor(lockedOrg);
    expect(plan.switches.find((s) => s.feature === FEATURE.CHANNELS)).toMatchObject({ enabled: false });
    expect(plan.switches.find((s) => s.feature === FEATURE.STOREFRONT)).toMatchObject({ enabled: false, changedAt: null });
  });

  it("answers a pass over many shops in one read (D8)", async () => {
    await access.set(adminId, lockedOrg, FEATURE.IMAGE_ENHANCEMENT, true);
    const allowed = await access.allowedOrgs(FEATURE.IMAGE_ENHANCEMENT, [lockedOrg]);
    expect([...allowed]).toEqual([lockedOrg]);
  });

  it("opens a new shop with AI listing on, which the admin can switch off for it (ai-listing-assist spec A15)", async () => {
    const { AdminOrgService } = await import("@server/catalog/org.service");
    const opened = await new AdminOrgService().createOrgWithOwner({ name: `Feature ${stamp} ai`, phone: "", email: `${stamp}-ai@example.invalid` }, adminId);
    try {
      expect(await access.can(opened.id, FEATURE.AI_LISTING)).toBe(true);
      await access.set(adminId, opened.id, FEATURE.AI_LISTING, false);
      expect(await access.can(opened.id, FEATURE.AI_LISTING)).toBe(false);
      expect((await access.planFor(opened.id)).switches.find((s) => s.feature === FEATURE.AI_LISTING)).toMatchObject({ enabled: false });
    } finally {
      await prisma.adminLog.deleteMany({ where: { resourceId: opened.id } });
      await prisma.orgMember.deleteMany({ where: { orgId: opened.id } });
      await prisma.org.deleteMany({ where: { id: opened.id } });
    }
  });

  it("the data migration turns AI listing on for an existing shop and leaves one switched off (ai-listing-assist D11)", async () => {
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync("prisma/migrations/20261216090000_ai_listing_feature/migration.sql", "utf8");
    const without = (await makeOrg("pre-ai")).id;
    const switchedOff = (await makeOrg("ai-off")).id;
    const rollback = new Error("rolled back: other suites' orgs keep their rows as they were");
    try {
      await access.set(adminId, switchedOff, FEATURE.AI_LISTING, false);
      // Run inside a transaction that is rolled back, so the migration touches no other suite's org.
      const seen = await prisma
        .$transaction(async (tx) => {
          await tx.$executeRawUnsafe(sql);
          const rows = await tx.orgFeature.findMany({ where: { orgId: { in: [without, switchedOff] }, feature: FEATURE.AI_LISTING } });
          throw Object.assign(rollback, { rows });
        })
        .catch((error: unknown) => (error === rollback ? (rollback as Error & { rows: { orgId: string; enabled: boolean }[] }).rows : Promise.reject(error)));
      expect(seen.find((r) => r.orgId === without)?.enabled).toBe(true);
      expect(seen.find((r) => r.orgId === switchedOff)?.enabled).toBe(false);
    } finally {
      await prisma.adminLog.deleteMany({ where: { resourceId: { in: [without, switchedOff] } } });
      await prisma.org.deleteMany({ where: { id: { in: [without, switchedOff] } } });
    }
  });

  it("opens a new shop with every feature on, and leaves one the admin switched off (Q37)", async () => {
    const { AdminOrgService } = await import("@server/catalog/org.service");
    const opened = await new AdminOrgService().createOrgWithOwner({ name: `Feature ${stamp} opened`, phone: "", email: `${stamp}-opened@example.invalid` }, adminId);
    try {
      expect(await access.forOrg(opened.id)).toEqual({ channels: true, storefront: true, imageEnhancement: true, aiListing: true });
      await access.set(adminId, opened.id, FEATURE.STOREFRONT, false);
      await access.grantAllToNewShop(opened.id);
      expect(await access.can(opened.id, FEATURE.STOREFRONT)).toBe(false);
    } finally {
      await prisma.adminLog.deleteMany({ where: { resourceId: opened.id } });
      await prisma.orgMember.deleteMany({ where: { orgId: opened.id } });
      await prisma.org.deleteMany({ where: { id: opened.id } });
    }
  });
});
