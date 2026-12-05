/**
 * social-selling/whatsapp-campaigns unit 1 against a real schema: a draft, its review (who gets it, who is skipped
 * and why, the cost) and its confirmation, now or at a minute, with the recipient snapshot (R1–R3, D1–D3, Q3, Q13).
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { approveTemplate } from "../helpers/whatsapp-templates";

describe.skipIf(!isDisposableDb)("whatsapp campaigns: model, review, confirm (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let lists: typeof import("@server/audience/contact-list.service").contactListService;
  let campaigns: typeof import("@server/campaigns/campaign.service").campaignService;
  let settings: typeof import("@server/campaigns/messaging-settings.service").messagingSettingsService;
  let errors: typeof import("@server/shared/domain-error");

  const stamp = `wc${Date.now().toString(36)}`;
  const TEMPLATE = `bb_new_arrivals_${stamp}`;
  let shop: string;
  let other: string;
  let actor: string;
  let templateId: string;
  let listId: string;
  let otherProduct: string;
  let n = 0;
  const phone = () => `+9195${String(Date.now()).slice(-6)}${String(++n).padStart(2, "0")}`;

  const contact = async (consent: "in" | "none" | "stopped") => {
    const { id } = await prisma.contact.create({ data: { orgId: shop, name: `C${++n}`, phoneE164: phone(), source: "ORDER" }, select: { id: true } });
    const change = { sender: shop, contactId: id, channel: "WHATSAPP" as const, source: "CHAT_KEYWORD" as const, evidence: { messageId: `${stamp}-${++n}` } };
    if (consent !== "none") await audience.recordOptIn(change);
    if (consent === "stopped") await audience.recordStop({ ...change, evidence: { messageId: `${stamp}-${++n}` } });
    return id;
  };

  const draft = (extra: Partial<Parameters<typeof campaigns.create>[2]> = {}) =>
    campaigns.create(shop, actor, { name: "New arrivals", templateId, values: {}, productIds: [], listId, scheduledAt: null, ...extra });

  const runJobs = (campaignId: string) =>
    prisma.$queryRawUnsafe<{ version: number; startMs: number }[]>(
      `SELECT (data->'payload'->>'version')::int AS version, (extract(epoch FROM start_after) * 1000)::float8 AS "startMs" FROM pgboss.job WHERE data->>'type' = 'campaigns.run' AND data->'payload'->>'campaignId' = $1`,
      campaignId,
    );

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    ({ contactListService: lists } = await import("@server/audience/contact-list.service"));
    ({ campaignService: campaigns } = await import("@server/campaigns/campaign.service"));
    ({ messagingSettingsService: settings } = await import("@server/campaigns/messaging-settings.service"));
    errors = await import("@server/shared/domain-error");
    const fixtures = await ensureFixtures();
    actor = fixtures.userId;
    other = fixtures.otherOrgId;
    shop = (await prisma.org.create({ data: { code: stamp.toUpperCase(), handle: stamp, name: "Campaign Shop", email: `${stamp}@example.invalid` }, select: { id: true } })).id;
    await prisma.channelConnection.create({ data: { orgId: shop, channel: "whatsapp", state: "CONNECTED", externalAccountId: `wa-${stamp}`, accessToken: "sealed-test" } });
    await approveTemplate(prisma, shop, TEMPLATE);
    templateId = (await prisma.whatsAppTemplate.findFirstOrThrow({ where: { orgId: shop, name: TEMPLATE }, select: { id: true } })).id;
    otherProduct = (
      await prisma.product.create({
        data: { name: `W ${stamp}`, slug: `w-${stamp}`, description: "fixture", price: 10_000, thumbnail: "https://example.invalid/w.webp", categoryId: fixtures.categoryId, orgId: other },
        select: { id: true },
      })
    ).id;

    // 12 on the list: 7 opted in, 2 opted in but already messaged today, 2 never opted in, 1 stopped.
    const fresh = await Promise.all(Array.from({ length: 7 }, () => contact("in")));
    const capped = await Promise.all(Array.from({ length: 2 }, () => contact("in")));
    const none = await Promise.all(Array.from({ length: 2 }, () => contact("none")));
    const stopped = await contact("stopped");
    for (const contactId of capped) {
      await prisma.marketingTouch.create({ data: { orgId: shop, contactId, channel: "WHATSAPP", sourceRef: `${stamp}-touch`, at: new Date() } });
    }
    listId = (await lists.createPicked(shop, "Regulars", { contactIds: [...fresh, ...capped, ...none, stopped] })).id;
  });

  beforeEach(async () => {
    await settings.setLimit(shop, actor, null);
  });

  afterAll(async () => {
    const ids = (await prisma.campaign.findMany({ where: { orgId: shop }, select: { id: true } })).map((c) => c.id);
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'campaignId' = ANY($1)`, ids);
    await prisma.product.deleteMany({ where: { id: otherProduct } });
    await prisma.channelConnection.deleteMany({ where: { orgId: shop } });
    await prisma.adminLog.deleteMany({ where: { resourceId: shop } });
    await prisma.org.delete({ where: { id: shop } });
  });

  it("reviews a list of 12 as 7 to get it and 5 skipped with reasons, with the estimate, writing nothing (spec A1, R2)", async () => {
    const campaign = await draft();
    const review = await campaigns.review(shop, campaign.id);

    expect(review).toMatchObject({
      listSize: 12,
      willGet: 7,
      skipped: { notOptedIn: 2, stopped: 1, howOften: 2 },
      category: "MARKETING",
      pricePaise: 87,
      estimatePaise: 7 * 87,
      overLimitPaise: 0,
      wouldHold: 0,
      connected: true,
      month: { limitSet: true, limitPaise: null },
    });
    const after = await prisma.campaign.findUniqueOrThrow({ where: { id: campaign.id }, select: { state: true, version: true, _count: { select: { recipients: true } } } });
    expect(after).toEqual({ state: "DRAFT", version: 1, _count: { recipients: 0 } });
  });

  it("shows how far past the month's limit it goes and how many would be held (ux.md journey 4)", async () => {
    await settings.setLimit(shop, actor, 10_000);
    await prisma.messagingSpend.upsert({
      where: { orgId_month: { orgId: shop, month: new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7) } },
      create: { orgId: shop, month: new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7), spentPaise: 9_700 },
      update: { spentPaise: 9_700 },
    });
    const review = await campaigns.review(shop, (await draft()).id);
    // Room is ₹3: three at 87 paise go, four are held; 609 - 300 = 309 over.
    expect(review).toMatchObject({ overLimitPaise: 309, wouldHold: 4, month: { spentPaise: 9_700, limitPaise: 10_000 } });
    await prisma.messagingSpend.deleteMany({ where: { orgId: shop } });
  });

  it("refuses a review without an approved template, a filled blank or a list (ux.md: Refused)", async () => {
    const refusal = async (p: Promise<unknown>) => p.then(() => null, (e: InstanceType<typeof errors.DomainError>) => e.field);
    expect(await refusal(campaigns.review(shop, (await draft({ templateId: null })).id))).toBe("templateId");
    expect(await refusal(campaigns.review(shop, (await draft({ listId: null })).id))).toBe("listId");

    const blanks = await prisma.whatsAppTemplate.create({
      data: { orgId: shop, name: `${TEMPLATE}_p`, language: "EN", category: "MARKETING", status: "APPROVED", content: { header: null, body: "Hi {{CUSTOMER_NAME}}, see {{PRODUCT}} now", footer: null, buttons: [] } },
      select: { id: true },
    });
    expect(await refusal(campaigns.review(shop, (await draft({ templateId: blanks.id })).id))).toBe("values.product");
    expect(await campaigns.review(shop, (await draft({ templateId: blanks.id, values: { product: "Eid abayas" } })).id)).toMatchObject({ willGet: 7 });

    await prisma.whatsAppTemplate.update({ where: { id: blanks.id }, data: { status: "PAUSED" } });
    expect(await refusal(campaigns.review(shop, (await draft({ templateId: blanks.id, values: { product: "Eid abayas" } })).id))).toBe("templateId");
  });

  it("refuses another shop's product, and a campaign is not another shop's to read (R1, R7)", async () => {
    await expect(draft({ productIds: [otherProduct] })).rejects.toMatchObject({ field: "productIds" });
    const campaign = await draft();
    await expect(campaigns.review(other, campaign.id)).rejects.toBeInstanceOf(errors.NotFoundError);
  });

  it("sends now: the snapshot, the confirmed count and the run job commit together (spec A1, R3, D3)", async () => {
    const campaign = await draft();
    const sent = await campaigns.confirm(shop, campaign.id, actor, { version: 1, count: 7, at: "now" });

    expect(sent).toMatchObject({ state: "SENDING", confirmedCount: 7, estimatePaise: 7 * 87, version: 2, scheduledById: actor, startedById: actor });
    // Everyone opted in is held for the run; the how-often rule is asked again at each send, and the run stops at 7 (Q3).
    const recipients = await prisma.campaignRecipient.groupBy({ by: ["state"], where: { campaignId: campaign.id }, _count: true });
    expect(recipients).toEqual([{ state: "PENDING", _count: 9 }]);
    expect(await runJobs(campaign.id)).toEqual([expect.objectContaining({ version: 2 })]);
    await expect(campaigns.confirm(shop, campaign.id, actor, { version: 2, count: 7, at: "now" })).rejects.toBeInstanceOf(errors.ConflictError);
    await expect(campaigns.edit(shop, campaign.id, 2, { name: "Late edit", templateId, values: {}, productIds: [], listId, scheduledAt: null })).rejects.toThrow("has started");
  });

  it("refuses to send to more than the shop saw on the button, and writes nothing (Q3)", async () => {
    const campaign = await draft();
    await expect(campaigns.confirm(shop, campaign.id, actor, { version: 1, count: 6, at: "now" })).rejects.toBeInstanceOf(errors.ConflictError);
    await expect(campaigns.confirm(shop, campaign.id, actor, { version: 9, count: 7, at: "now" })).rejects.toBeInstanceOf(errors.ConflictError);
    expect(await prisma.campaign.findUniqueOrThrow({ where: { id: campaign.id }, select: { state: true, _count: { select: { recipients: true } } } })).toEqual({
      state: "DRAFT",
      _count: { recipients: 0 },
    });
    expect(await runJobs(campaign.id)).toEqual([]);
  });

  it("refuses to send before the limit step is answered or while WhatsApp is not connected (ux.md: Not connected / no limit set)", async () => {
    const campaign = await draft();
    await prisma.messagingSettings.update({ where: { orgId: shop }, data: { limitSetAt: null } });
    await expect(campaigns.confirm(shop, campaign.id, actor, { version: 1, count: 7, at: "now" })).rejects.toThrow("Set a monthly limit");
    await settings.setLimit(shop, actor, null);
    await prisma.channelConnection.updateMany({ where: { orgId: shop }, data: { state: "NEEDS_RECONNECT" } });
    await expect(campaigns.confirm(shop, campaign.id, actor, { version: 1, count: 7, at: "now" })).rejects.toThrow("Connect WhatsApp");
    await prisma.channelConnection.updateMany({ where: { orgId: shop }, data: { state: "CONNECTED" } });
  });

  it("schedules for its minute, and an edit before it starts returns it to a draft with no snapshot (spec A2, R3, R5, Q13)", async () => {
    const past = await draft({ scheduledAt: new Date(Date.now() - 60_000) });
    await expect(campaigns.confirm(shop, past.id, actor, { version: 1, count: 7, at: "scheduled" })).rejects.toMatchObject({ field: "scheduledAt" });

    const friday = new Date(Date.now() + 3 * 86_400_000);
    const campaign = await draft({ scheduledAt: friday });
    const scheduled = await campaigns.confirm(shop, campaign.id, actor, { version: 1, count: 7, at: "scheduled" });
    expect(scheduled).toMatchObject({ state: "SCHEDULED", scheduledAt: friday.toISOString(), confirmedCount: 7, startedById: null });
    expect((await runJobs(campaign.id)).map((j) => [j.version, Math.round(j.startMs)])).toEqual([[2, friday.getTime()]]);

    const edited = await campaigns.edit(shop, campaign.id, 2, { name: "Eid offer", templateId, values: {}, productIds: [], listId, scheduledAt: friday });
    expect(edited).toMatchObject({ state: "DRAFT", version: 3, confirmedCount: null, name: "Eid offer" });
    expect(await prisma.campaignRecipient.count({ where: { campaignId: campaign.id } })).toBe(0);
    await expect(campaigns.edit(shop, campaign.id, 2, { name: "Stale", templateId, values: {}, productIds: [], listId, scheduledAt: null })).rejects.toBeInstanceOf(errors.ConflictError);
  });
});
