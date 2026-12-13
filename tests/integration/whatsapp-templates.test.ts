/**
 * social-selling/whatsapp-sending unit 3 against a real schema: starters submitted once, a shop's own
 * template, Meta's verdicts kept in step, and the send going in the buyer's approved template (D5; R5–R7; A4, A5).
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("whatsapp templates (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let templates: typeof import("@server/campaigns/whatsapp-template.service").whatsAppTemplateService;
  let port: typeof import("@server/campaigns/whatsapp-send.service").whatsAppSendService;
  let settings: typeof import("@server/campaigns/messaging-settings.service").messagingSettingsService;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let channelsPort: typeof import("@server/channels/whatsapp-port.service");
  let C: typeof import("@server/campaigns/campaigns.types");
  let A: typeof import("@server/audience/consent.types");
  let T: typeof import("@server/campaigns/templates");
  let rates: typeof import("@server/campaigns/rates").WHATSAPP_RATES;
  type MetaTemplate = import("@server/channels/whatsapp-port.service").MetaTemplate;
  type Created = import("@server/channels/whatsapp-port.service").TemplateCreateOutcome;

  const stamp = `wt${Date.now().toString(36)}`;
  let shop: string;
  let other: string;
  let actor: string;
  let connectionId: string;
  let n = 0;

  /** Meta's side: what the account holds, and what each call did. */
  let atMeta: MetaTemplate[] = [];
  let created: Array<{ name: string; language: string; category: string; components: unknown }> = [];
  let deleted: string[] = [];
  let complete = true;
  let createAnswer: (name: string) => Created = (name) => ({ outcome: "created", metaId: `meta-${name}-${++n}`, status: "PENDING", category: null });

  const reset = async () => {
    const orgId = { in: [shop, other] };
    await prisma.whatsAppTemplate.deleteMany({ where: { orgId } });
    await prisma.whatsAppSend.deleteMany({ where: { orgId } });
    await prisma.marketingTouch.deleteMany({ where: { orgId } });
    await prisma.messagingSpend.deleteMany({ where: { orgId } });
    await prisma.messagingSettings.deleteMany({ where: { orgId } });
    atMeta = [];
    complete = true;
    created = [];
    deleted = [];
    createAnswer = (name) => ({ outcome: "created", metaId: `meta-${name}-${++n}`, status: "PENDING", category: null });
  };

  const contact = async (language = "EN") => {
    const c = await prisma.contact.create({
      data: { orgId: shop, phoneE164: `+9196${String(Date.now()).slice(-6)}${String(++n).padStart(2, "0")}`, source: A.CONTACT_SOURCE.ORDER, language },
      select: { id: true },
    });
    await audience.recordOptIn({ sender: shop, contactId: c.id, channel: A.CONSENT_CHANNEL.WHATSAPP, source: A.CONSENT_SOURCE.CHECKOUT_BOX, evidence: { orderId: `${stamp}-${n}` } });
    return c.id;
  };

  const send = (contactId: string, name = "bb_offer", purpose: "MARKETING" | "UTILITY" = "MARKETING") =>
    port.deliverByWhatsApp({
      orgId: shop,
      contactId,
      template: { name, language: C.TEMPLATE_LANGUAGE.EN },
      values: { PRODUCT: "Kurta" },
      purpose: C.SEND_PURPOSE[purpose],
      sourceRef: `test:${stamp}`,
      idempotencyKey: `${stamp}-${++n}`,
    });

  const rows = () => prisma.whatsAppTemplate.findMany({ where: { orgId: shop }, orderBy: { name: "asc" } });
  const approve = (name: string, language = "EN", category = "MARKETING") =>
    prisma.whatsAppTemplate.updateMany({ where: { orgId: shop, name, language }, data: { status: "APPROVED", category } });

  const fact = (templateId: string, status: string, conn = connectionId, reason: string | null = null) =>
    ({ kind: "template-status", key: `${stamp}-${++n}`, connectionId: conn, platform: "whatsapp", occurredAt: new Date(), templateId, name: null, language: null, status, reason }) as never;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ whatsAppTemplateService: templates } = await import("@server/campaigns/whatsapp-template.service"));
    ({ whatsAppSendService: port } = await import("@server/campaigns/whatsapp-send.service"));
    ({ messagingSettingsService: settings } = await import("@server/campaigns/messaging-settings.service"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    channelsPort = await import("@server/channels/whatsapp-port.service");
    C = await import("@server/campaigns/campaigns.types");
    A = await import("@server/audience/consent.types");
    T = await import("@server/campaigns/templates");
    ({ WHATSAPP_RATES: rates } = await import("@server/campaigns/rates"));
    ({ orgId: shop, otherOrgId: other, userId: actor } = await ensureFixtures());
    const { encryptSecret } = await import("@server/shared/crypto");
    connectionId = (
      await prisma.channelConnection.create({
        data: { orgId: shop, channel: "whatsapp", state: "CONNECTED", externalBusinessId: `${stamp}-waba`, externalPhoneId: `${stamp}-phone`, accessToken: encryptSecret("EAAGtest"), connectedById: actor, connectedAt: new Date() },
        select: { id: true },
      })
    ).id;
    channelsPort.whatsAppPort.use({
      createTemplate: async (orgId, t) => {
        if (orgId !== shop) return { outcome: "not-connected" };
        created.push(t);
        const answer = createAnswer(t.name);
        if (answer.outcome === "created") atMeta.push({ metaId: answer.metaId, name: t.name, language: t.language, status: "PENDING", category: t.category, rejectedReason: null });
        return answer;
      },
      listTemplates: async (orgId) => (orgId === shop ? { templates: atMeta, complete } : null),
      deleteTemplate: async (_orgId, metaId) => {
        deleted.push(metaId);
        atMeta = atMeta.filter((t) => t.metaId !== metaId);
        return true;
      },
    });
  });

  beforeEach(reset);

  afterAll(async () => {
    channelsPort?.whatsAppPort.use(null);
    await reset();
    await prisma.channelConnection.deleteMany({ where: { id: connectionId } });
    await prisma.adminLog.deleteMany({ where: { action: { startsWith: "WHATSAPP_TEMPLATE_" }, metadata: { path: ["orgId"], equals: shop } } });
    await prisma.contact.deleteMany({ where: { orgId: shop, phoneE164: { startsWith: "+9196" } } });
  });

  it("submits every starter once on connect, each In review with its price, and a second look submits none (spec A4, R5)", async () => {
    expect(await templates.reconcile(shop)).toMatchObject({ submitted: T.starterTemplates().length });
    const list = await templates.list(shop);
    expect(list).toHaveLength(Object.keys(C.STARTER_KEY).length);
    for (const t of list) {
      expect(t.status).toBe(C.TEMPLATE_STATUS.IN_REVIEW);
      expect(t.pricePaise).toBe(rates.paisePerMessage[t.category]);
    }
    expect(list.find((t) => t.starterKey === C.STARTER_KEY.ORDER_UPDATE)?.pricePaise).toBe(rates.paisePerMessage.UTILITY);
    expect(await templates.reconcile(shop)).toMatchObject({ submitted: 0 });
    expect(created).toHaveLength(T.starterTemplates().length);
  });

  it("goes to Meta with named blanks, examples, and the STOP line on marketing (Q5, Q22)", async () => {
    await templates.reconcile(shop);
    const offer = created.find((t) => t.name === "bb_offer") as { components: Array<Record<string, unknown>> };
    const body = offer.components.find((c) => c.type === "BODY") as { text: string; example: { body_text_named_params: Array<{ param_name: string }> } };
    expect(body.text).toContain("{{customer_name}}");
    expect(body.example.body_text_named_params.map((p) => p.param_name)).toEqual(["customer_name", "shop_name", "product", "price"].filter((p) => body.text.includes(`{{${p}}}`)));
    expect(offer.components.find((c) => c.type === "FOOTER")).toMatchObject({ text: "Reply STOP to stop messages" });
    const update = created.find((t) => t.name === "bb_order_update") as { components: Array<Record<string, unknown>> };
    expect(update.components.find((c) => c.type === "FOOTER")).toBeUndefined();
  });

  it("adopts a starter Meta already holds rather than submitting it twice (Q3: only what is missing)", async () => {
    atMeta.push({ metaId: "meta-old-offer", name: "bb_offer", language: "en", status: "APPROVED", category: "MARKETING", rejectedReason: null });
    await templates.reconcile(shop);
    expect(created.map((t) => t.name)).not.toContain("bb_offer");
    expect((await rows()).find((r) => r.name === "bb_offer")).toMatchObject({ metaId: "meta-old-offer", status: "APPROVED", starterKey: "offer" });
  });

  it("does not submit Hindi until a native reader has checked it (Q3, Q26)", async () => {
    expect(T.starterTemplates().every((t) => t.language === C.TEMPLATE_LANGUAGE.EN)).toBe(T.HINDI_REVIEWED_ON === null);
    expect(T.starterTemplates("2026-12-04").filter((t) => t.language === C.TEMPLATE_LANGUAGE.HI)).toHaveLength(Object.keys(C.STARTER_KEY).length);
  });

  it("keeps a submission whose answer was lost, and the look asks again only after an hour (ADR-0090)", async () => {
    createAnswer = () => ({ outcome: "uncertain" });
    await templates.reconcile(shop);
    expect((await rows()).every((r) => r.status === "SUBMITTING" && r.metaId === null)).toBe(true);
    createAnswer = (name) => ({ outcome: "created", metaId: `meta-${name}-${++n}`, status: "PENDING", category: null });
    expect(await templates.reconcile(shop)).toMatchObject({ submitted: 0 });
    expect(await templates.reconcile(shop, new Date(Date.now() + 61 * 60_000))).toMatchObject({ submitted: T.starterTemplates().length });
    expect((await rows()).every((r) => r.status === "IN_REVIEW" && r.metaId)).toBe(true);
  });

  it("submits a shop's copy of a starter, edited, and shows it In review (spec A5, R6)", async () => {
    const t = await templates.create(shop, actor, {
      title: "Eid offer",
      language: C.TEMPLATE_LANGUAGE.EN,
      category: C.MESSAGE_CATEGORY.MARKETING,
      header: null,
      body: "Hi {{CUSTOMER_NAME}}! Our Eid edit: {{PRODUCT}} at {{PRICE}}.",
      buttons: [{ kind: "QUICK_REPLY", text: "Show me" }],
    });
    expect(t).toMatchObject({ name: "eid_offer", status: C.TEMPLATE_STATUS.IN_REVIEW, starterKey: null, pricePaise: rates.paisePerMessage.MARKETING });
    expect(t.content.footer).toBe("Reply STOP to stop messages");
    expect(await prisma.adminLog.count({ where: { action: "WHATSAPP_TEMPLATE_SUBMITTED", resourceId: t.id, adminId: actor } })).toBe(1);
    await expect(templates.create(shop, actor, { title: "Eid offer", language: "EN", category: "MARKETING", header: null, body: "Hi there", buttons: [] })).rejects.toThrow(C.CAMPAIGNS_COPY.templateExists);
  });

  it("refuses what the editor refuses, before Meta is asked (ux.md: Editor refused)", async () => {
    const base = { title: "x", language: C.TEMPLATE_LANGUAGE.EN, category: C.MESSAGE_CATEGORY.MARKETING, header: null, buttons: [] as never[] };
    await expect(templates.create(shop, actor, { ...base, body: "{{PRODUCT}} is here" })).rejects.toThrow(C.CAMPAIGNS_COPY.templateBlankAtEdge);
    await expect(templates.create(shop, actor, { ...base, body: "a".repeat(1025) })).rejects.toThrow(C.CAMPAIGNS_COPY.templateTooLong);
    await expect(templates.create(shop, actor, { ...base, body: "Hi {{ORDER_TOTAL}} there" })).rejects.toThrow(C.CAMPAIGNS_COPY.templateUnknownBlank);
    const buttons = Array.from({ length: 4 }, (_, i) => ({ kind: "QUICK_REPLY" as const, text: `b${i}` }));
    await expect(templates.create(shop, actor, { ...base, body: "Hi there", buttons })).rejects.toThrow(C.CAMPAIGNS_COPY.templateTooManyButtons);
    await expect(templates.create(shop, actor, { ...base, header: "{{PRODUCT}}", body: "Hi there" })).rejects.toThrow(C.CAMPAIGNS_COPY.templateHeader);
    await expect(templates.create(shop, actor, { ...base, body: "Hi there", buttons: [{ kind: "URL", text: "Shop", url: "http://x" }] })).rejects.toThrow(C.CAMPAIGNS_COPY.templateButton);
    expect(created).toHaveLength(0);
  });

  it("keeps Meta's verdicts in step from its status facts, for the shop that holds the connection only (Q7)", async () => {
    await templates.reconcile(shop);
    const offer = (await rows()).find((r) => r.name === "bb_offer")!;
    await templates.statuses([fact(offer.metaId!, "rejected", connectionId, "x".repeat(400))]);
    const rejected = (await rows()).find((r) => r.id === offer.id)!;
    expect(rejected.status).toBe("REJECTED");
    expect(rejected.rejectionReason).toHaveLength(T.MAX_REASON);
    await templates.statuses([fact(offer.metaId!, "approved", "someone-elses-connection")]);
    expect((await rows()).find((r) => r.id === offer.id)!.status).toBe("REJECTED");
    await templates.statuses([fact(offer.metaId!, "approved")]);
    expect((await rows()).find((r) => r.id === offer.id)).toMatchObject({ status: "APPROVED", rejectionReason: null });
  });

  it("takes Meta's new category from the daily look, and prices the send as Meta says (Q14, spec hazard)", async () => {
    await templates.reconcile(shop);
    atMeta = atMeta.map((t) => (t.name === "bb_offer" ? { ...t, status: "APPROVED", category: "UTILITY" } : t));
    await templates.reconcile(shop);
    await settings.setLimit(shop, actor, null);
    const answer = await send(await contact());
    expect(answer).toMatchObject({ outcome: C.SEND_OUTCOME.SENT_QUEUED, estimatePaise: rates.paisePerMessage.UTILITY });
  });

  it("sends in the buyer's language when that template is approved, else English (R7)", async () => {
    await templates.reconcile(shop);
    await prisma.whatsAppTemplate.create({ data: { orgId: shop, name: "bb_offer", language: "HI", category: "MARKETING", status: "IN_REVIEW", content: {} } });
    await approve("bb_offer", "EN");
    await settings.setLimit(shop, actor, null);
    const hindiBuyer = await contact("HI");
    const first = await send(hindiBuyer);
    expect((await prisma.whatsAppSend.findUniqueOrThrow({ where: { id: first.sendId } })).language).toBe("EN");
    await approve("bb_offer", "HI");
    const second = await send(await contact("HI"));
    expect((await prisma.whatsAppSend.findUniqueOrThrow({ where: { id: second.sendId } })).language).toBe("HI");
  });

  it("skips a send with no approved template, reserving nothing (Q7, Q27)", async () => {
    await templates.reconcile(shop);
    await settings.setLimit(shop, actor, null);
    const answer = await send(await contact());
    expect(answer).toMatchObject({ outcome: C.SEND_OUTCOME.SKIPPED, reason: C.SKIP_REASON.NO_TEMPLATE });
    expect((await port.spendThisMonth(shop)).reservedPaise).toBe(0);
    await prisma.whatsAppTemplate.updateMany({ where: { orgId: shop, name: "bb_offer" }, data: { status: "APPROVED", archivedAt: new Date() } });
    expect(await send(await contact())).toMatchObject({ reason: C.SKIP_REASON.NO_TEMPLATE });
  });

  it("archives here and deletes at Meta, and the look deletes one Meta still holds (Q7)", async () => {
    await templates.reconcile(shop);
    const [first, second] = (await rows()).filter((r) => r.metaId);
    await templates.archive(shop, actor, first.id);
    expect(deleted).toEqual([first.metaId]);
    expect((await rows()).find((r) => r.id === first.id)?.archivedAt).not.toBeNull();
    await prisma.whatsAppTemplate.update({ where: { id: second.id }, data: { archivedAt: new Date() } });
    await templates.reconcile(shop);
    expect(deleted).toContain(second.metaId);
    expect(created.filter((t) => t.name === second.name)).toHaveLength(1);
    await expect(templates.archive(other, actor, second.id)).rejects.toThrow(C.CAMPAIGNS_COPY.templateNotFound);
  });

  it("turns a template Meta no longer holds Disabled, but only from a whole list (review finding)", async () => {
    await templates.reconcile(shop);
    const gone = atMeta.find((t) => t.name === "bb_offer")!;
    atMeta = atMeta.filter((t) => t !== gone);
    complete = false;
    await templates.reconcile(shop);
    expect((await rows()).find((r) => r.metaId === gone.metaId)?.status).toBe("IN_REVIEW");
    complete = true;
    await templates.reconcile(shop);
    expect((await rows()).find((r) => r.metaId === gone.metaId)?.status).toBe("DISABLED");
    expect(created.filter((t) => t.name === "bb_offer")).toHaveLength(1);
  });

  it("does nothing for a shop whose WhatsApp is not connected", async () => {
    expect(await templates.reconcile(other)).toEqual({ submitted: 0, updated: 0 });
    expect(await prisma.whatsAppTemplate.count({ where: { orgId: other } })).toBe(0);
  });
});
