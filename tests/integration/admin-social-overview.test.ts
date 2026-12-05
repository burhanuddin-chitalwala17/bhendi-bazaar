/**
 * The admin's social overview against a real schema (social-home R5, D4). The counts are
 * platform-wide, so each is asserted as the change this suite's own rows make. Owns its world.
 */
import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { isDisposableDb } from "../helpers/test-db";
import { CONNECTION_STATE, SOCIAL_PLATFORM } from "@server/channels/channel-connection.types";
import { META_EVENT_STATE } from "@server/channels/meta-event.types";
import { SEND_PURPOSE, TEMPLATE_LANGUAGE, WA_SEND_STATE } from "@server/campaigns/campaigns.types";
import type { AdminSocialOverview, SocialPlatformOverview } from "@server/analytics/social.types";

const HOUR = 3_600_000;

describe.skipIf(!isDisposableDb)("admin social overview (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let social: typeof import("@server/analytics/social.service");
  const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const orgIds: string[] = [];
  let broken: string;
  let healthy: string;
  let before: AdminSocialOverview;
  const today = new Date().toISOString().slice(0, 10);

  const row = (o: AdminSocialOverview, platform: string): SocialPlatformOverview => {
    const found = o.platforms.find((p) => p.platform === platform);
    if (!found) throw new Error(`no ${platform} row`);
    return found;
  };

  const newOrg = async (label: string) => {
    const org = await prisma.org.create({
      data: { code: `SO-${label}-${RUN}`.slice(0, 30), handle: `so-${label}-${RUN}`.toLowerCase(), name: `Social ${label} ${RUN}`, email: `so-${label}-${RUN}@example.invalid` },
      select: { id: true },
    });
    orgIds.push(org.id);
    return org.id;
  };

  const connect = (orgId: string, channel: string, state: string, n: number) =>
    prisma.channelConnection.create({
      data: { orgId, channel, state, accessToken: state === CONNECTION_STATE.DISCONNECTED || state === CONNECTION_STATE.SETUP_FAILED ? null : "sealed-placeholder", externalAccountId: `SO-${n}-${RUN}`, externalPhoneId: channel === SOCIAL_PLATFORM.WHATSAPP ? `PN-${n}-${RUN}` : null },
      select: { id: true },
    });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    social = await import("@server/analytics/social.service");
    before = await social.adminSocialOverview();

    broken = await newOrg("broken");
    healthy = await newOrg("healthy");
    const wa = await connect(broken, SOCIAL_PLATFORM.WHATSAPP, CONNECTION_STATE.NEEDS_RECONNECT, 1);
    await connect(broken, SOCIAL_PLATFORM.INSTAGRAM, CONNECTION_STATE.CONNECTED, 2);
    await connect(healthy, SOCIAL_PLATFORM.WHATSAPP, CONNECTION_STATE.CONNECTED, 3);
    // Gone, and failed before it began: neither is a connected shop.
    const gone = await newOrg("gone");
    await connect(gone, SOCIAL_PLATFORM.INSTAGRAM, CONNECTION_STATE.DISCONNECTED, 4);
    const failed = await newOrg("failed");
    await connect(failed, SOCIAL_PLATFORM.WHATSAPP, CONNECTION_STATE.SETUP_FAILED, 5);

    const at = new Date();
    await prisma.metaEvent.createMany({
      data: [
        { product: SOCIAL_PLATFORM.WHATSAPP, field: "messages", connectionId: wa.id, externalAccountId: `SO-1-${RUN}`, dedupeKey: `so-dead-${RUN}`, occurredAt: at, state: META_EVENT_STATE.DEAD, sealedPayload: "x" },
        { product: SOCIAL_PLATFORM.WHATSAPP, field: "messages", connectionId: wa.id, externalAccountId: `SO-1-${RUN}`, dedupeKey: `so-old-${RUN}`, occurredAt: at, receivedAt: new Date(at.getTime() - 30 * HOUR), state: META_EVENT_STATE.DEAD, sealedPayload: "x" },
        { product: SOCIAL_PLATFORM.WHATSAPP, field: "messages", connectionId: wa.id, externalAccountId: `SO-1-${RUN}`, dedupeKey: `so-done-${RUN}`, occurredAt: at, state: META_EVENT_STATE.DONE, sealedPayload: "x" },
      ],
    });
    await prisma.$executeRaw`
      INSERT INTO "MetaUnroutedCount" ("day", "product", "unrouted") VALUES (${today}::date, ${SOCIAL_PLATFORM.INSTAGRAM}, 2)
      ON CONFLICT ("day", "product") DO UPDATE SET "unrouted" = "MetaUnroutedCount"."unrouted" + 2`;

    const contact = await prisma.contact.create({ data: { orgId: broken, phoneE164: `+9199${Date.now().toString().slice(-8)}`, source: "ORDER" }, select: { id: true } });
    const send = (key: string, state: string) => ({
      orgId: broken, contactId: contact.id, templateName: "t", language: TEMPLATE_LANGUAGE.EN, values: {}, purpose: SEND_PURPOSE.MARKETING, sourceRef: "s", idempotencyKey: `${key}-${RUN}`, state,
    });
    await prisma.whatsAppSend.createMany({
      data: [send("failed", WA_SEND_STATE.FAILED), send("uncertain", WA_SEND_STATE.UNCERTAIN), send("sent", WA_SEND_STATE.SENT)],
    });
  });

  afterAll(async () => {
    await prisma.$executeRaw`UPDATE "MetaUnroutedCount" SET "unrouted" = "unrouted" - 2 WHERE "day" = ${today}::date AND "product" = ${SOCIAL_PLATFORM.INSTAGRAM}`;
    await prisma.whatsAppSend.deleteMany({ where: { orgId: { in: orgIds } } });
    await prisma.contact.deleteMany({ where: { orgId: { in: orgIds } } });
    await prisma.metaEvent.deleteMany({ where: { dedupeKey: { endsWith: RUN } } });
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: orgIds } } });
    await prisma.org.deleteMany({ where: { id: { in: orgIds } } });
  });

  it("shows one shop's WhatsApp as needing attention, named so it can be opened (spec A3)", async () => {
    const after = await social.adminSocialOverview();
    const wa = row(after, SOCIAL_PLATFORM.WHATSAPP);
    // The broken shop and the one whose setup failed (Q5).
    expect(wa.needingAttention.count - row(before, SOCIAL_PLATFORM.WHATSAPP).needingAttention.count).toBe(2);
    expect(wa.needingAttention.shops).toContainEqual({ orgId: broken, name: `Social broken ${RUN}` });
    expect(wa.needingAttention.shops.some((s) => s.orgId === healthy)).toBe(false);
    expect(row(after, SOCIAL_PLATFORM.INSTAGRAM).needingAttention.shops.some((s) => s.orgId === broken)).toBe(false);
  });

  it("counts a shop connected per platform, a reconnect still its own, never a disconnected or failed one (Q5)", async () => {
    const after = await social.adminSocialOverview();
    expect(row(after, SOCIAL_PLATFORM.WHATSAPP).connected - row(before, SOCIAL_PLATFORM.WHATSAPP).connected).toBe(2);
    expect(row(after, SOCIAL_PLATFORM.INSTAGRAM).connected - row(before, SOCIAL_PLATFORM.INSTAGRAM).connected).toBe(1);
  });

  it("counts dead events of the last day and today's unrouted ones as failing, per platform (Q5)", async () => {
    const after = await social.adminSocialOverview();
    expect(row(after, SOCIAL_PLATFORM.WHATSAPP).eventsFailing - row(before, SOCIAL_PLATFORM.WHATSAPP).eventsFailing).toBe(1);
    expect(row(after, SOCIAL_PLATFORM.INSTAGRAM).eventsFailing - row(before, SOCIAL_PLATFORM.INSTAGRAM).eventsFailing).toBe(2);
  });

  it("counts failed and uncertain sends on WhatsApp only, and leaves the onboarding limit out (Q2, Q4)", async () => {
    const after = await social.adminSocialOverview();
    expect((row(after, SOCIAL_PLATFORM.WHATSAPP).sendsFailing ?? 0) - (row(before, SOCIAL_PLATFORM.WHATSAPP).sendsFailing ?? 0)).toBe(2);
    expect(row(after, SOCIAL_PLATFORM.INSTAGRAM).sendsFailing).toBeNull();
    expect(after.platforms.every((p) => p.onboarding === null)).toBe(true);
  });
});
