/**
 * social-selling/whatsapp-sending unit 2 against a real schema: the send job, Meta's statuses, and spend
 * settled to what Meta charged (D2, Q11; spec R4, A6).
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { approveTemplate, dropTemplates } from "../helpers/whatsapp-templates";

describe.skipIf(!isDisposableDb)("whatsapp send job and statuses (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let port: typeof import("@server/campaigns/whatsapp-send.service").whatsAppSendService;
  let delivery: typeof import("@server/campaigns/whatsapp-delivery.service");
  let settings: typeof import("@server/campaigns/messaging-settings.service").messagingSettingsService;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let channelsPort: typeof import("@server/channels/whatsapp-port.service");
  let C: typeof import("@server/campaigns/campaigns.types");
  let A: typeof import("@server/audience/consent.types");
  let rates: typeof import("@server/campaigns/rates").WHATSAPP_RATES;
  type Outcome = import("@server/channels/conversation-source.types").SendOutcome;

  const stamp = `wj${Date.now().toString(36)}`;
  const PHONE_ID = `${stamp}-phone`;
  let shop: string;
  let other: string;
  let actor: string;
  let connectionId: string;
  let otherConnectionId: string;
  let n = 0;
  let calls: Array<{ orgId: string; message: unknown }> = [];
  let answer: () => Outcome = () => ({ outcome: "sent", platformMessageId: `wamid.${++n}` });

  const contact = async () => {
    const c = await prisma.contact.create({
      data: { orgId: shop, phoneE164: `+9198${String(Date.now()).slice(-6)}${String(++n).padStart(2, "0")}`, source: A.CONTACT_SOURCE.ORDER },
      select: { id: true },
    });
    await audience.recordOptIn({ sender: shop, contactId: c.id, channel: A.CONSENT_CHANNEL.WHATSAPP, source: A.CONSENT_SOURCE.CHECKOUT_BOX, evidence: { orderId: `${stamp}-${n}` } });
    return c.id;
  };

  const queue = async (purpose: "MARKETING" | "UTILITY" = "MARKETING") => {
    const a = await port.deliverByWhatsApp({
      orgId: shop,
      contactId: await contact(),
      template: { name: purpose === "UTILITY" ? "order_update" : "offer", language: C.TEMPLATE_LANGUAGE.HI },
      values: { PRODUCT: "Kurta", PRICE: "₹499" },
      purpose: C.SEND_PURPOSE[purpose],
      sourceRef: `test:${stamp}`,
      idempotencyKey: `${stamp}-${++n}`,
    });
    expect(a.outcome).toBe(C.SEND_OUTCOME.SENT_QUEUED);
    return a.sendId;
  };

  const row = (id: string) => prisma.whatsAppSend.findUniqueOrThrow({ where: { id } });
  const spend = () => port.spendThisMonth(shop);

  const status = (callbackRef: string, s: "sent" | "delivered" | "read" | "failed", extra: Record<string, unknown> = {}) =>
    ({
      kind: "message-status",
      key: `${stamp}-${++n}`,
      connectionId,
      platform: "whatsapp",
      occurredAt: new Date(),
      messageId: `wamid.status.${callbackRef}`,
      status: s,
      recipientKey: null,
      callbackRef,
      errorCode: null,
      pricingCategory: s === "delivered" || s === "read" ? "marketing" : null,
      billable: s === "delivered" || s === "read" ? true : null,
      windowClosesAt: null,
      ...extra,
    }) as never;

  const reset = async () => {
    const orgId = { in: [shop, other] };
    await prisma.whatsAppSend.deleteMany({ where: { orgId } });
    await prisma.marketingTouch.deleteMany({ where: { orgId } });
    await prisma.messagingSpend.deleteMany({ where: { orgId } });
    await prisma.messagingSettings.deleteMany({ where: { orgId } });
    calls = [];
    answer = () => ({ outcome: "sent", platformMessageId: `wamid.${++n}` });
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ whatsAppSendService: port } = await import("@server/campaigns/whatsapp-send.service"));
    delivery = await import("@server/campaigns/whatsapp-delivery.service");
    ({ messagingSettingsService: settings } = await import("@server/campaigns/messaging-settings.service"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    channelsPort = await import("@server/channels/whatsapp-port.service");
    C = await import("@server/campaigns/campaigns.types");
    A = await import("@server/audience/consent.types");
    ({ WHATSAPP_RATES: rates } = await import("@server/campaigns/rates"));
    ({ orgId: shop, otherOrgId: other, userId: actor } = await ensureFixtures());
    await approveTemplate(prisma, shop, "offer", "HI");
    await approveTemplate(prisma, shop, "order_update", "HI", "UTILITY");
    const { encryptSecret } = await import("@server/shared/crypto");
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: [shop, other] }, channel: "whatsapp" } });
    const make = (orgId: string, phoneId: string) =>
      prisma.channelConnection.create({
        data: { orgId, channel: "whatsapp", state: "CONNECTED", externalBusinessId: `${phoneId}-waba`, externalPhoneId: phoneId, accessToken: encryptSecret("EAAGtest-token"), connectedById: actor, connectedAt: new Date() },
        select: { id: true },
      });
    connectionId = (await make(shop, PHONE_ID)).id;
    otherConnectionId = (await make(other, `${PHONE_ID}-other`)).id;
    channelsPort.whatsAppPort.use({
      sendTemplate: async (orgId, message) => {
        calls.push({ orgId, message });
        return answer();
      },
    });
  });

  beforeEach(async () => {
    await reset();
    await settings.setLimit(shop, actor, null);
  });

  afterAll(async () => {
    await dropTemplates(prisma, shop, ["offer", "order_update"]);
    channelsPort?.whatsAppPort.use(null);
    await reset();
    await prisma.connectionLane.deleteMany({ where: { connectionId: { in: [connectionId, otherConnectionId] } } });
    await prisma.channelConnection.deleteMany({ where: { id: { in: [connectionId, otherConnectionId] } } });
    await prisma.adminLog.deleteMany({ where: { resourceId: { in: [shop, other] }, action: { startsWith: "MESSAGING_" } } });
    await prisma.contact.deleteMany({ where: { orgId: shop, phoneE164: { startsWith: "+9198" } } });
    await prisma.contact.deleteMany({ where: { orgId: shop, phoneE164: null, bsuid: null, source: "ORDER" } });
  });

  it("sends a queued row once, carrying our row id and the template's named blanks (D2)", async () => {
    const id = await queue();
    await delivery.whatsAppDelivery.run(shop, id);
    await delivery.whatsAppDelivery.run(shop, id);
    expect(calls).toHaveLength(1);
    expect(calls[0].message).toMatchObject({ callbackRef: id, name: "offer", language: "hi" });
    // Named blanks: their order is not what Meta reads (Q22).
    const values = (calls[0].message as { values: unknown[] }).values;
    expect(values).toHaveLength(2);
    expect(values).toEqual(expect.arrayContaining([{ name: "product", text: "Kurta" }, { name: "price", text: "₹499" }]));
    expect((calls[0].message as { to: { phone: string } }).to.phone).toMatch(/^9198\d+$/);
    expect(await row(id)).toMatchObject({ state: C.WA_SEND_STATE.SENT, platformMessageId: expect.stringMatching(/^wamid\./) });
  });

  it("two jobs for one row race: only one calls Meta (D2, the claim is the lock)", async () => {
    const id = await queue();
    await Promise.all([delivery.whatsAppDelivery.run(shop, id), delivery.whatsAppDelivery.run(shop, id), delivery.whatsAppDelivery.run(shop, id)]);
    expect(calls).toHaveLength(1);
  });

  it("a status from a connection no shop holds is passed over, never an error", async () => {
    const id = await queue();
    await delivery.whatsAppDelivery.run(shop, id);
    await expect(delivery.whatsAppDelivery.statuses([{ ...(status(id, "delivered") as object), connectionId: "no-such-connection" } as never])).resolves.toBeUndefined();
    expect(await row(id)).toMatchObject({ state: C.WA_SEND_STATE.SENT, settledAt: null });
  });

  it("settles a delivered send to Meta's category, once, releasing its reservation (spec R4, Q11)", async () => {
    const id = await queue();
    await delivery.whatsAppDelivery.run(shop, id);
    expect(await spend()).toMatchObject({ reservedPaise: rates.paisePerMessage.MARKETING, spentPaise: 0 });
    await delivery.whatsAppDelivery.statuses([status(id, "delivered")]);
    await delivery.whatsAppDelivery.statuses([status(id, "delivered"), status(id, "read")]);
    expect(await spend()).toMatchObject({ reservedPaise: 0, spentPaise: rates.paisePerMessage.MARKETING });
    expect(await row(id)).toMatchObject({ state: C.WA_SEND_STATE.READ, actualPaise: rates.paisePerMessage.MARKETING });
  });

  it("charges a utility send Meta re-billed as marketing at the marketing rate (spec hazard, Q23)", async () => {
    const id = await queue("UTILITY");
    await delivery.whatsAppDelivery.run(shop, id);
    expect(await spend()).toMatchObject({ reservedPaise: rates.paisePerMessage.UTILITY });
    await delivery.whatsAppDelivery.statuses([status(id, "read")]);
    const s = await spend();
    expect(s).toMatchObject({ reservedPaise: 0, spentPaise: rates.paisePerMessage.MARKETING });
    expect(Number.isInteger(s.spentPaise)).toBe(true);
  });

  it("counts nothing for a message Meta says is not billable", async () => {
    const id = await queue();
    await delivery.whatsAppDelivery.run(shop, id);
    await delivery.whatsAppDelivery.statuses([status(id, "delivered", { billable: false })]);
    expect(await spend()).toMatchObject({ reservedPaise: 0, spentPaise: 0 });
  });

  it("a failed status names why and releases the reservation (D2)", async () => {
    const id = await queue();
    await delivery.whatsAppDelivery.run(shop, id);
    await delivery.whatsAppDelivery.statuses([status(id, "failed", { errorCode: 131026 })]);
    expect(await row(id)).toMatchObject({ state: C.WA_SEND_STATE.FAILED, failReason: C.WA_FAIL_REASON.NOT_ON_WHATSAPP });
    expect(await spend()).toMatchObject({ reservedPaise: 0, spentPaise: 0 });
    // A late delivered never moves a failed row back, nor charges it.
    await delivery.whatsAppDelivery.statuses([status(id, "delivered")]);
    expect(await row(id)).toMatchObject({ state: C.WA_SEND_STATE.FAILED });
    expect(await spend()).toMatchObject({ spentPaise: 0 });
  });

  it("ignores a status from another shop's number that names our row", async () => {
    const id = await queue();
    await delivery.whatsAppDelivery.run(shop, id);
    await delivery.whatsAppDelivery.statuses([{ ...(status(id, "delivered") as object), connectionId: otherConnectionId } as never]);
    expect(await row(id)).toMatchObject({ state: C.WA_SEND_STATE.SENT, settledAt: null });
  });

  it("a busy lane puts the row back without counting a try", async () => {
    const id = await queue();
    answer = () => ({ outcome: "busy" });
    await delivery.whatsAppDelivery.run(shop, id);
    expect(await row(id)).toMatchObject({ state: C.WA_SEND_STATE.QUEUED, attempts: 0 });
  });

  it("Meta's slow-down is tried again, then failed as LIMIT with nothing charged", async () => {
    const id = await queue();
    answer = () => ({ outcome: "not-sent", error: "rate_limited", retryAfterSeconds: 1 });
    for (let i = 0; i < delivery.MAX_ATTEMPTS - 1; i++) {
      await delivery.whatsAppDelivery.run(shop, id);
      expect(await row(id)).toMatchObject({ state: C.WA_SEND_STATE.QUEUED, attempts: i + 1 });
    }
    await delivery.whatsAppDelivery.run(shop, id);
    expect(await row(id)).toMatchObject({ state: C.WA_SEND_STATE.FAILED, failReason: C.WA_FAIL_REASON.LIMIT });
    expect(await spend()).toMatchObject({ reservedPaise: 0, spentPaise: 0 });
  });

  it("a lost answer is never sent again, and counts at its estimate if no status ever comes (ADR-0090, Q24)", async () => {
    const id = await queue();
    answer = () => ({ outcome: "uncertain" });
    await delivery.whatsAppDelivery.run(shop, id);
    await delivery.whatsAppDelivery.run(shop, id);
    expect(calls).toHaveLength(1);
    expect(await row(id)).toMatchObject({ state: C.WA_SEND_STATE.UNCERTAIN, settledAt: null });
    const late = new Date(Date.now() + (delivery.UNCERTAIN_SETTLE_HOURS + 1) * 3600_000);
    await delivery.whatsAppDelivery.run(shop, id, late);
    expect(await spend()).toMatchObject({ reservedPaise: 0, spentPaise: rates.paisePerMessage.MARKETING });
  });

  it("a lost answer that a status later explains is settled by the status", async () => {
    const id = await queue();
    answer = () => ({ outcome: "uncertain" });
    await delivery.whatsAppDelivery.run(shop, id);
    await delivery.whatsAppDelivery.statuses([status(id, "delivered", { pricingCategory: "utility" })]);
    expect(await row(id)).toMatchObject({ state: C.WA_SEND_STATE.DELIVERED });
    expect(await spend()).toMatchObject({ reservedPaise: 0, spentPaise: rates.paisePerMessage.UTILITY });
  });

  it("a contact whose number went after the send was queued fails as NO_NUMBER without calling Meta", async () => {
    const id = await queue();
    await prisma.contact.update({ where: { id: (await row(id)).contactId }, data: { phoneE164: null, bsuid: null } });
    await delivery.whatsAppDelivery.run(shop, id);
    expect(calls).toHaveLength(0);
    expect(await row(id)).toMatchObject({ state: C.WA_SEND_STATE.FAILED, failReason: C.WA_FAIL_REASON.NO_NUMBER });
    expect(await spend()).toMatchObject({ reservedPaise: 0 });
  });

  it("the port sends under the number's messages lease and answers busy while the inbox holds it (A-D9)", async () => {
    const sent: unknown[] = [];
    const real = channelsPort.createWhatsAppPort({
      messages: { sendTemplate: async (_token: string, phoneId: string, message: unknown) => (sent.push({ phoneId, message }), { platformMessageId: "wamid.real" }) },
    });
    const msg = { to: { phone: "919800000000" }, name: "offer", language: "en", values: [], callbackRef: "row-1" };
    expect(await real.sendTemplate(shop, msg)).toEqual({ outcome: "sent", platformMessageId: "wamid.real" });
    expect(sent).toEqual([{ phoneId: PHONE_ID, message: msg }]);
    const { connectionLaneRepository, LANE } = await import("@server/channels/connection-lane.repository");
    expect(await connectionLaneRepository.claim(connectionId, LANE.MESSAGES, "inbox-holder", 30)).toBe(true);
    expect(await real.sendTemplate(shop, msg)).toEqual({ outcome: "busy" });
    await connectionLaneRepository.release(connectionId, LANE.MESSAGES, "inbox-holder");
  });
});
