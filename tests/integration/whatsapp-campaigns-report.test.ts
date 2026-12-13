/**
 * social-selling/whatsapp-campaigns unit 3 against a real schema: the report's figures, read from the recipients and
 * their sends (R6, D5, A3, A4).
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { approveTemplate } from "../helpers/whatsapp-templates";

describe.skipIf(!isDisposableDb)("whatsapp campaigns: report (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let lists: typeof import("@server/audience/contact-list.service").contactListService;
  let campaigns: typeof import("@server/campaigns/campaign.service").campaignService;
  let runner: typeof import("@server/campaigns/campaign-run.service").campaignRunService;

  const stamp = `wp${Date.now().toString(36)}`;
  const TEMPLATE = `bb_rep_${stamp}`;
  let shop: string;
  let actor: string;
  let templateId: string;
  let n = 0;

  const confirmed = async (k: number) => {
    const ids: string[] = [];
    for (let i = 0; i < k; i++) {
      const { id } = await prisma.contact.create({
        data: { orgId: shop, name: `Buyer ${++n}`, phoneE164: `+9193${String(Date.now()).slice(-6)}${String(++n).padStart(2, "0")}`, source: "ORDER" },
        select: { id: true },
      });
      await audience.recordOptIn({ sender: shop, contactId: id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `${stamp}-${++n}` } });
      ids.push(id);
    }
    const listId = (await lists.createPicked(shop, `List ${++n}`, { contactIds: ids })).id;
    const draft = await campaigns.create(shop, actor, { name: "New arrivals", templateId, values: {}, productIds: [], listId, scheduledAt: null });
    return campaigns.confirm(shop, draft.id, actor, { version: 1, count: k, at: "now" });
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    ({ contactListService: lists } = await import("@server/audience/contact-list.service"));
    ({ campaignService: campaigns } = await import("@server/campaigns/campaign.service"));
    ({ campaignRunService: runner } = await import("@server/campaigns/campaign-run.service"));
    const settings = (await import("@server/campaigns/messaging-settings.service")).messagingSettingsService;
    actor = (await ensureFixtures()).userId;
    shop = (
      await prisma.org.create({
        data: { code: stamp.toUpperCase(), handle: stamp, name: "Report Shop", email: `${stamp}@example.invalid` },
        select: { id: true },
      })
    ).id;
    await prisma.channelConnection.create({
      data: { orgId: shop, channel: "whatsapp", state: "CONNECTED", externalAccountId: `wa-${stamp}`, accessToken: "sealed-test" },
    });
    await approveTemplate(prisma, shop, TEMPLATE);
    templateId = (await prisma.whatsAppTemplate.findFirstOrThrow({ where: { orgId: shop, name: TEMPLATE }, select: { id: true } })).id;
    await settings.setLimit(shop, actor, null);
  });

  afterAll(async () => {
    const ids = (await prisma.campaign.findMany({ where: { orgId: shop }, select: { id: true } })).map((c) => c.id);
    const sendIds = (await prisma.whatsAppSend.findMany({ where: { orgId: shop }, select: { id: true } })).map((s) => s.id);
    await prisma.$executeRawUnsafe(
      `DELETE FROM pgboss.job WHERE data->'payload'->>'campaignId' = ANY($1) OR data->'payload'->>'sendId' = ANY($2)`,
      ids,
      sendIds,
    );
    await prisma.channelConnection.deleteMany({ where: { orgId: shop } });
    await prisma.adminLog.deleteMany({ where: { resourceId: shop } });
    await prisma.org.delete({ where: { id: shop } });
  });

  it("shows delivered and read counts, failures by reason and the actual cost from settled sends (spec A4, R6, D5)", async () => {
    const campaign = await confirmed(5);
    expect(await runner.run({ orgId: shop, campaignId: campaign.id, version: campaign.version })).toBe("done");

    // Meta's statuses, as the message-status sink leaves them: three delivered, one read, one not on WhatsApp.
    const rows = await prisma.whatsAppSend.findMany({ where: { orgId: shop, sourceRef: `campaign:${campaign.id}` }, select: { id: true }, orderBy: { id: "asc" } });
    const at = new Date();
    for (const [i, row] of rows.entries()) {
      const data =
        i < 3
          ? { state: "DELIVERED", actualPaise: 86, settledAt: at }
          : i === 3
            ? { state: "READ", actualPaise: 86, settledAt: at }
            : { state: "FAILED", failReason: "NOT_ON_WHATSAPP" };
      await prisma.whatsAppSend.update({ where: { id: row.id }, data });
    }

    expect(await campaigns.report(shop, campaign.id)).toEqual({
      confirmed: 5,
      sent: 5,
      delivered: 4,
      read: 1,
      failed: { total: 1, byReason: { NOT_ON_WHATSAPP: 1 } },
      skipped: { total: 0, byReason: {} },
      notSent: { total: 0, byReason: {} },
      pending: 0,
      costPaise: 344,
    });
  });

  it("stopped before anyone went: every one not sent, none charged, and the report says so (spec A3, R5)", async () => {
    const campaign = await confirmed(3);
    await campaigns.stop(shop, campaign.id, actor);
    expect(await campaigns.report(shop, campaign.id)).toMatchObject({
      confirmed: 3,
      sent: 0,
      notSent: { total: 3, byReason: { STOPPED: 3 } },
      pending: 0,
      costPaise: 0,
    });
  });

  it("a hold Send held released counts as sent, not skipped (R6, Q21c, Q22i)", async () => {
    const campaign = await confirmed(2);
    expect(await runner.run({ orgId: shop, campaignId: campaign.id, version: campaign.version })).toBe("done");
    // One was held at the limit (its recipient SKIPPED with the send kept), then Send held released it and Meta delivered.
    const [held] = await prisma.campaignRecipient.findMany({ where: { campaignId: campaign.id }, select: { contactId: true, sendId: true }, take: 1 });
    await prisma.campaignRecipient.update({ where: { campaignId_contactId: { campaignId: campaign.id, contactId: held.contactId } }, data: { state: "SKIPPED", reason: "LIMIT" } });
    await prisma.whatsAppSend.update({ where: { id: held.sendId! }, data: { state: "DELIVERED" } });
    expect(await campaigns.report(shop, campaign.id)).toMatchObject({ sent: 2, delivered: 1, skipped: { total: 0, byReason: {} } });

    await prisma.whatsAppSend.update({ where: { id: held.sendId! }, data: { state: "HELD" } });
    expect(await campaigns.report(shop, campaign.id)).toMatchObject({ sent: 1, skipped: { total: 1, byReason: { LIMIT: 1 } } });
  });

  it("another shop's campaign has no report (R7)", async () => {
    const campaign = await confirmed(1);
    await expect(campaigns.report("someone-else", campaign.id)).rejects.toThrow("Campaign not found");
  });
});
