/**
 * social-selling/audience unit 5 against a real schema: the port's first-offer purpose (Q33), the run's
 * 100-a-day pace, its counts and Send's refusals (D5, A6).
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { approveTemplate, dropTemplates } from "../helpers/whatsapp-templates";

describe.skipIf(!isDisposableDb)("audience first offer (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let port: typeof import("@server/campaigns/whatsapp-send.service").whatsAppSendService;
  let settings: typeof import("@server/campaigns/messaging-settings.service").messagingSettingsService;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let offers: typeof import("@server/audience/first-offer.service").firstOfferService;
  let C: typeof import("@server/campaigns/campaigns.types");
  let A: typeof import("@server/audience/consent.types");
  let rates: typeof import("@server/campaigns/rates").WHATSAPP_RATES;

  const stamp = `fo${Date.now().toString(36)}`;
  const TEMPLATE = "bb_first_offer";
  let shop: string;
  let actor: string;
  let productId: string;
  let connectionId: string;
  let n = 0;

  const phone = () => `+9196${String(Date.now()).slice(-6)}${String(++n).padStart(2, "0")}`;
  const notYet = async (source: "PHONE_SYNC" | "UPLOAD" | "ORDER" = "PHONE_SYNC") =>
    (await prisma.contact.create({ data: { orgId: shop, phoneE164: phone(), name: `Buyer ${n}`, source }, select: { id: true } })).id;

  const offer = (contactId: string, key = `${stamp}-${++n}`, quickReplies?: string[]) =>
    port.deliverByWhatsApp({
      orgId: shop,
      contactId,
      template: { name: TEMPLATE, language: C.TEMPLATE_LANGUAGE.EN },
      values: { customer_name: "Ayesha", shop_name: "Shop", product: "Abaya" },
      purpose: C.SEND_PURPOSE.FIRST_OFFER,
      sourceRef: `test:${stamp}`,
      idempotencyKey: key,
      quickReplies,
    });
  const firstOfferAt = async (id: string) => (await prisma.contact.findUniqueOrThrow({ where: { id }, select: { firstOfferAt: true } })).firstOfferAt;

  const reset = async () => {
    await prisma.whatsAppSend.deleteMany({ where: { orgId: shop } });
    await prisma.marketingTouch.deleteMany({ where: { orgId: shop } });
    await prisma.messagingSpend.deleteMany({ where: { orgId: shop } });
    await prisma.messagingSettings.deleteMany({ where: { orgId: shop } });
    await prisma.firstOfferRun.deleteMany({ where: { orgId: shop } });
    await prisma.contact.deleteMany({ where: { orgId: shop } });
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ whatsAppSendService: port } = await import("@server/campaigns/whatsapp-send.service"));
    ({ messagingSettingsService: settings } = await import("@server/campaigns/messaging-settings.service"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    ({ firstOfferService: offers } = await import("@server/audience/first-offer.service"));
    C = await import("@server/campaigns/campaigns.types");
    A = await import("@server/audience/consent.types");
    ({ WHATSAPP_RATES: rates } = await import("@server/campaigns/rates"));
    const fixtures = await ensureFixtures();
    ({ orgId: shop, userId: actor } = fixtures);
    await approveTemplate(prisma, shop, TEMPLATE);
    productId = (
      await prisma.product.create({
        data: { name: `${stamp} Black nidha abaya`, slug: `${stamp}-abaya`, description: "Abaya", price: 220_000, weight: 1, thumbnail: "https://cdn.example.invalid/x.jpg", categoryId: fixtures.categoryId, orgId: shop },
        select: { id: true },
      })
    ).id;
    const { encryptSecret } = await import("@server/shared/crypto");
    await prisma.channelConnection.deleteMany({ where: { orgId: shop, channel: "whatsapp" } });
    connectionId = (
      await prisma.channelConnection.create({
        data: { orgId: shop, channel: "whatsapp", state: "CONNECTED", externalBusinessId: `${stamp}-waba`, externalPhoneId: `${stamp}-phone`, accessToken: encryptSecret("EAAGtest-token"), connectedById: actor, connectedAt: new Date() },
        select: { id: true },
      })
    ).id;
  });

  beforeEach(reset);

  afterAll(async () => {
    await reset();
    await dropTemplates(prisma, shop, [TEMPLATE]);
    await prisma.connectionLane.deleteMany({ where: { connectionId } });
    await prisma.channelConnection.deleteMany({ where: { id: connectionId } });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.adminLog.deleteMany({ where: { action: { in: ["FIRST_OFFER_STARTED", "WHATSAPP_HELD_SENT"] }, adminId: actor } });
    await prisma.adminLog.deleteMany({ where: { resourceId: shop, action: { startsWith: "MESSAGING_" } } });
  });

  describe("the port's first-offer purpose (Q33)", () => {
    it("queues to a Not yet contact on its claim, with a touch, the marketing estimate and the quick-reply payloads", async () => {
      await settings.setLimit(shop, actor, null);
      const id = await notYet();
      const answer = await offer(id, undefined, [`FO_YES:${id}`, `FO_STOP:${id}`]);
      expect(answer).toMatchObject({ outcome: C.SEND_OUTCOME.SENT_QUEUED, estimatePaise: rates.paisePerMessage.MARKETING });
      expect(await firstOfferAt(id)).not.toBeNull();
      expect(await port.whatsAppCounts(shop, id)).toEqual({ today: 1, week: 1 });
      expect(await prisma.whatsAppSend.findFirstOrThrow({ where: { orgId: shop, contactId: id } })).toMatchObject({ purpose: "FIRST_OFFER", quickReplies: [`FO_YES:${id}`, `FO_STOP:${id}`] });
    });

    it("the send job hands the payloads to WhatsApp with the row (Q33)", async () => {
      await settings.setLimit(shop, actor, null);
      const id = await notYet();
      const answer = await offer(id, undefined, [`FO_YES:${id}`, `FO_STOP:${id}`]);
      const channelsPort = await import("@server/channels/whatsapp-port.service");
      const calls: unknown[] = [];
      channelsPort.whatsAppPort.use({ sendTemplate: async (_orgId, message) => (calls.push(message), { outcome: "sent", platformMessageId: `wamid.${stamp}` }) });
      try {
        const { whatsAppDelivery } = await import("@server/campaigns/whatsapp-delivery.service");
        await whatsAppDelivery.run(shop, answer.sendId);
      } finally {
        channelsPort.whatsAppPort.use(null);
      }
      expect(calls).toEqual([expect.objectContaining({ name: TEMPLATE, quickReplies: [`FO_YES:${id}`, `FO_STOP:${id}`] })]);
    });

    it("sends no second first offer, and none to someone who stopped (consent-core Q11)", async () => {
      await settings.setLimit(shop, actor, null);
      const id = await notYet();
      await offer(id);
      // A week later, past how-often: the claim is what refuses it.
      await prisma.marketingTouch.deleteMany({ where: { orgId: shop } });
      expect(await offer(id)).toMatchObject({ outcome: C.SEND_OUTCOME.SKIPPED, reason: C.SKIP_REASON.ALREADY_OFFERED });
      const stopped = await notYet();
      await audience.recordStop({ sender: shop, contactId: stopped, channel: A.CONSENT_CHANNEL.WHATSAPP, source: A.CONSENT_SOURCE.CHAT_KEYWORD, evidence: { messageId: `${stamp}-${n}` } });
      expect(await offer(stopped)).toMatchObject({ outcome: C.SEND_OUTCOME.SKIPPED, reason: C.SKIP_REASON.STOPPED });
      expect(await firstOfferAt(stopped)).toBeNull();
    });

    it("a held offer skipped on how-often at release gives its claim back; a contact removed from the phone is never claimed", async () => {
      await settings.setLimit(shop, actor, 10_000);
      await prisma.messagingSpend.create({ data: { orgId: shop, month: new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7), spentPaise: 10_000, reservedPaise: 0 } });
      const id = await notYet();
      expect(await offer(id)).toMatchObject({ outcome: C.SEND_OUTCOME.HELD });
      for (let i = 0; i < 3; i++) await prisma.marketingTouch.create({ data: { orgId: shop, contactId: id, channel: "EMAIL", sourceRef: `t${i}`, at: new Date() } });
      await settings.setLimit(shop, actor, null);
      expect(await port.sendHeld(shop, actor)).toMatchObject({ queued: 0, skipped: 1 });
      expect(await firstOfferAt(id)).toBeNull();

      const removed = await notYet();
      await prisma.contact.update({ where: { id: removed }, data: { removedFromPhoneAt: new Date() } });
      expect(await offer(removed)).toMatchObject({ outcome: C.SEND_OUTCOME.SKIPPED, reason: C.SKIP_REASON.ALREADY_OFFERED });
      expect(await firstOfferAt(removed)).toBeNull();
    });

    it("a marketing purpose still asks consent: a Not yet contact is skipped (D1)", async () => {
      await settings.setLimit(shop, actor, null);
      const id = await notYet();
      const answer = await port.deliverByWhatsApp({ orgId: shop, contactId: id, template: { name: TEMPLATE, language: "EN" }, values: {}, purpose: C.SEND_PURPOSE.MARKETING, sourceRef: "t", idempotencyKey: `${stamp}-m${++n}` });
      expect(answer).toMatchObject({ outcome: C.SEND_OUTCOME.SKIPPED, reason: C.SKIP_REASON.NOT_OPTED_IN });
    });

    it("is still under how-often: a skip there leaves the contact unclaimed", async () => {
      await settings.setLimit(shop, actor, null);
      const id = await notYet();
      for (let i = 0; i < 3; i++) await prisma.marketingTouch.create({ data: { orgId: shop, contactId: id, channel: "EMAIL", sourceRef: `t${i}`, at: new Date() } });
      expect(await offer(id)).toMatchObject({ outcome: C.SEND_OUTCOME.SKIPPED, reason: C.SKIP_REASON.HOW_OFTEN });
      expect(await firstOfferAt(id)).toBeNull();
    });

    it("is still under the spending limit: held keeps the claim, Send held releases it, and a STOP meanwhile wins", async () => {
      await settings.setLimit(shop, actor, 10_000);
      await prisma.messagingSpend.create({ data: { orgId: shop, month: new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7), spentPaise: 10_000, reservedPaise: 0 } });
      const kept = await notYet();
      const stops = await notYet();
      expect(await offer(kept)).toMatchObject({ outcome: C.SEND_OUTCOME.HELD, reason: C.HELD_REASON.LIMIT });
      expect(await offer(stops)).toMatchObject({ outcome: C.SEND_OUTCOME.HELD });
      expect(await firstOfferAt(kept)).not.toBeNull();
      await audience.recordStop({ sender: shop, contactId: stops, channel: A.CONSENT_CHANNEL.WHATSAPP, source: A.CONSENT_SOURCE.CHAT_KEYWORD, evidence: { messageId: `${stamp}-${n}` } });
      await settings.setLimit(shop, actor, null);
      expect(await port.sendHeld(shop, actor)).toEqual({ queued: 1, skipped: 1, stillHeld: 0 });
      expect(await prisma.whatsAppSend.findFirstOrThrow({ where: { contactId: stops } })).toMatchObject({ state: "SKIPPED", reason: C.SKIP_REASON.STOPPED });
    });
  });

  describe("the run (D5, A6)", () => {
    const at = (iso: string) => new Date(iso);
    const DAY1 = at("2026-12-03T05:00:00Z");
    const DAY2 = at("2026-12-04T05:00:00Z");

    it("shows the cost before Send, sends 100 an IST day, once each, and counts yes, stop and no answer (A6)", async () => {
      await settings.setLimit(shop, actor, null);
      await prisma.contact.createMany({ data: Array.from({ length: 103 }, () => ({ orgId: shop, phoneE164: phone(), source: "PHONE_SYNC" })) });
      await notYet("ORDER");
      const view = await offers.view(shop, DAY1);
      expect(view).toMatchObject({ eligible: 103, blocked: null, pricePaise: rates.paisePerMessage.MARKETING, estimatePaise: 103 * rates.paisePerMessage.MARKETING, doneBy: "2026-12-04" });
      expect(view.products.map((p) => p.id)).toContain(productId);

      const run = await offers.start(shop, actor, { productId, count: 103 }, DAY1);
      expect(run).toMatchObject({ state: "RUNNING", total: 103, sent: 0 });
      expect(await offers.run(shop, run.id, DAY1)).toBe("tomorrow");
      expect(await prisma.whatsAppSend.count({ where: { orgId: shop, state: "QUEUED" } })).toBe(100);
      expect(await offers.run(shop, run.id, DAY1)).toBe("tomorrow");
      expect(await prisma.whatsAppSend.count({ where: { orgId: shop } })).toBe(100);

      expect(await offers.run(shop, run.id, DAY2)).toBe("done");
      expect(await prisma.whatsAppSend.count({ where: { orgId: shop, state: "QUEUED" } })).toBe(103);
      const sends = await prisma.whatsAppSend.findMany({ where: { orgId: shop }, select: { contactId: true, quickReplies: true, values: true } });
      expect(new Set(sends.map((s) => s.contactId)).size).toBe(103);
      expect(sends[0].quickReplies).toEqual([`FO_YES:${sends[0].contactId}`, `FO_STOP:${sends[0].contactId}`]);
      expect(sends[0].values).toMatchObject({ product: `${stamp} Black nidha abaya`, customer_name: "there" });

      const [y1, y2, s1] = sends.map((s) => s.contactId);
      for (const id of [y1, y2]) {
        await audience.recordOptIn({ sender: shop, contactId: id, channel: A.CONSENT_CHANNEL.WHATSAPP, source: A.CONSENT_SOURCE.FIRST_OFFER, evidence: { messageId: `${stamp}-${id}`, button: "YES" } });
      }
      await audience.recordStop({ sender: shop, contactId: s1, channel: A.CONSENT_CHANNEL.WHATSAPP, source: A.CONSENT_SOURCE.FIRST_OFFER, evidence: { messageId: `${stamp}-${s1}`, button: "STOP" } });
      const after = await offers.view(shop, DAY2);
      expect(after.run).toMatchObject({ state: "DONE", total: 103, sent: 103, yes: 2, stop: 1, noAnswer: 100 });
      expect(after.eligible).toBe(0);
      expect(await audience.may(shop, y1, A.CONSENT_CHANNEL.WHATSAPP)).toEqual({ yes: true });
    }, 120_000);

    it("refuses Send while blocked, past the count shown, with no one left, and while a run is going", async () => {
      await notYet();
      await expect(offers.start(shop, actor, { productId, count: 1 })).rejects.toMatchObject({ status: 409 });
      await settings.setLimit(shop, actor, null);
      await notYet("UPLOAD");
      await expect(offers.start(shop, actor, { productId, count: 1 })).rejects.toMatchObject({ status: 409 });
      await expect(offers.start(shop, actor, { productId: "nope", count: 2 })).rejects.toMatchObject({ status: 404 });
      await offers.start(shop, actor, { productId, count: 2 });
      await expect(offers.start(shop, actor, { productId, count: 2 })).rejects.toMatchObject({ status: 409 });
      expect(await prisma.firstOfferRun.count({ where: { orgId: shop } })).toBe(1);
    });

    it("never sends past the count the shop confirmed: contacts arriving meanwhile wait for the next Send", async () => {
      await settings.setLimit(shop, actor, null);
      await notYet();
      await notYet();
      const run = await offers.start(shop, actor, { productId, count: 2 }, DAY1);
      await notYet("UPLOAD");
      expect(await offers.run(shop, run.id, DAY1)).toBe("done");
      expect(await prisma.whatsAppSend.count({ where: { orgId: shop } })).toBe(2);
      expect((await offers.view(shop, DAY1)).eligible).toBe(1);
    });

    it("a contact skipped on how-often waits for the next morning; a lost connection ends the run", async () => {
      await settings.setLimit(shop, actor, null);
      const busy = await notYet();
      await prisma.marketingTouch.create({ data: { orgId: shop, contactId: busy, channel: "EMAIL", sourceRef: "t", at: DAY1 } });
      const run = await offers.start(shop, actor, { productId, count: 1 }, DAY1);
      expect(await offers.run(shop, run.id, DAY1)).toBe("tomorrow");
      expect(await firstOfferAt(busy)).toBeNull();
      expect(await offers.run(shop, run.id, DAY2)).toBe("done");
      expect(await firstOfferAt(busy)).not.toBeNull();

      await notYet();
      const next = await offers.start(shop, actor, { productId, count: 1 }, DAY2);
      await prisma.channelConnection.update({ where: { id: connectionId }, data: { state: "NEEDS_RECONNECT" } });
      try {
        expect(await offers.run(shop, next.id, DAY2)).toBe("done");
      } finally {
        await prisma.channelConnection.update({ where: { id: connectionId }, data: { state: "CONNECTED" } });
      }
      expect(await prisma.firstOfferRun.findUniqueOrThrow({ where: { id: next.id } })).toMatchObject({ state: "DONE", sent: 0 });
    });

    it("a hold at the spending limit waits for the next morning without spending a day's place", async () => {
      await settings.setLimit(shop, actor, 10_000);
      await prisma.messagingSpend.create({ data: { orgId: shop, month: "2026-12", spentPaise: 10_000, reservedPaise: 0 } });
      await notYet();
      await notYet();
      const run = await offers.start(shop, actor, { productId, count: 2 }, DAY1);
      expect(await offers.run(shop, run.id, DAY1)).toBe("tomorrow");
      expect(await prisma.firstOfferRun.findUniqueOrThrow({ where: { id: run.id } })).toMatchObject({ sent: 0, sentToday: 0 });
      expect(await prisma.whatsAppSend.count({ where: { orgId: shop, state: "HELD" } })).toBe(1);
    });
  });
});
