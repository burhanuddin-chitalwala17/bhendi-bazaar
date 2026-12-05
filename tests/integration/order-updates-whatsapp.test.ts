/**
 * notification-hub/order-updates unit 2 against a real schema: with the shop's switch on, confirmed, shipped and
 * delivered go to an opted-in buyer on WhatsApp as utility sends; everyone else, and every receipt, by email; a
 * WhatsApp update not delivered in 15 minutes is followed by the email (D2–D4; spec A1–A3, R5).
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { approveTemplate, dropTemplates } from "../helpers/whatsapp-templates";

type Sent = { to: string; subject: string; html: string; idempotencyKey?: string };

describe.skipIf(!isDisposableDb)("order updates on WhatsApp, else email (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let hub: typeof import("@server/notifications/notifications.service").notificationsService;
  let emailService: typeof import("@server/notifications/email.service").emailService;
  let settings: typeof import("@server/campaigns/messaging-settings.service").messagingSettingsService;
  let sendService: typeof import("@server/campaigns/whatsapp-send.service").whatsAppSendService;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let resolveJob: typeof import("@server/shared/jobs/jobs.registry").resolveJob;
  let JOBS: typeof import("@server/shared/jobs/jobs.config");
  let N: typeof import("@server/notifications/notification.types");
  let K: typeof import("@server/notifications/notice.types");
  let A: typeof import("@server/audience/consent.types");
  let C: typeof import("@server/campaigns/campaigns.types");

  const stamp = `ou${Date.now().toString(36)}`;
  let shop: string;
  let actor: string;
  let n = 0;
  let sends: Sent[] = [];
  const orderIds: string[] = [];

  const ours = { eventKey: { startsWith: stamp } };

  const buyer = async (whatsApp: boolean) => {
    n += 1;
    const email = `${stamp}-${n}@example.invalid`;
    const c = await prisma.contact.create({
      data: { orgId: shop, name: "Asha", phoneE164: `+9197${String(Date.now()).slice(-6)}${String(n).padStart(2, "0")}`, email, source: A.CONTACT_SOURCE.ORDER },
      select: { id: true },
    });
    if (whatsApp) {
      await audience.recordOptIn({ sender: shop, contactId: c.id, channel: A.CONSENT_CHANNEL.WHATSAPP, source: A.CONSENT_SOURCE.CHECKOUT_BOX, evidence: { orderId: `${stamp}-${n}` } });
    }
    const code = `BB-${stamp.slice(-5).toUpperCase()}${n}`;
    const order = await prisma.order.create({
      data: {
        code,
        address: { fullName: "Asha", email, mobile: "+919812345678", addressLine1: "12 Lane", city: "Pune", state: "MH", pincode: "411001", country: "India" },
        itemsTotal: 10_000, discount: 0, grandTotal: 10_000, paymentStatus: "paid", paymentId: `pay-${code}`, paidAt: new Date(),
      },
      select: { id: true },
    });
    orderIds.push(order.id);
    return { contactId: c.id, email, orderId: order.id, code };
  };

  const emit = (input: Parameters<typeof hub.emit>[1]) => prisma.$transaction((tx) => hub.emit(tx, input));

  /** The receipt, confirmed, shipped and delivered, as checkout and fulfilment emit them. */
  async function anOrderTold(b: { email: string; orderId: string; code: string }) {
    const base = { orgId: shop, audience: N.NOTIFICATION_AUDIENCE.BUYER, recipientRef: b.email };
    await emit({ ...base, kind: N.ORDER_EVENT_KIND.RECEIPT, facts: { orderId: b.orderId }, eventKey: `${stamp}:${b.orderId}:receipt` });
    await emit({ ...base, kind: N.ORDER_EVENT_KIND.CONFIRMED, facts: { orderId: b.orderId }, eventKey: `${stamp}:${b.orderId}:confirmed` });
    const facts = { orderId: b.orderId, orderCode: b.code, parcelCode: `${b.code}-SH1`, orgId: shop, shopName: "Fixture shop", city: "Pune", since: new Date().toISOString() };
    for (const kind of [K.NOTICE_KIND.BOOKED_BUYER, K.NOTICE_KIND.DELIVERED]) {
      await emit({ ...base, kind, facts, eventKey: `${stamp}:${b.orderId}:${kind}` });
    }
  }

  const deliveries = (email: string) =>
    prisma.delivery.findMany({
      where: { ...ours, recipientId: email },
      orderBy: [{ eventKey: "asc" }, { at: "asc" }],
      select: { id: true, channel: true, state: true, reason: true, eventKey: true },
    });
  const byEvent = async (email: string) =>
    (await deliveries(email)).map((d) => `${d.eventKey.split(":").pop()} ${d.channel} ${d.state}${d.reason ? ` ${d.reason}` : ""}`).sort();

  /** Run every queued job of `type` for our deliveries, each twice, until none is new. */
  async function drain(type = "notify.deliver"): Promise<void> {
    const done = new Set<string>();
    for (;;) {
      const ids = (await prisma.delivery.findMany({ where: ours, select: { id: true } })).map((d) => d.id);
      const rows = (
        await prisma.$queryRawUnsafe<{ id: string; data: unknown }[]>(
          `SELECT id::text, data FROM ${JOBS.JOBS_SCHEMA}.job WHERE name = $1 AND data->>'type' = $2 AND data->'payload'->>'deliveryId' = ANY($3)`,
          JOBS.JOBS_QUEUE,
          type,
          ids,
        )
      ).filter((r) => !done.has(r.id));
      if (rows.length === 0) return;
      for (const row of [...rows, ...rows]) {
        const { definition, payload } = resolveJob(row.data);
        await definition.handler({ jobId: row.id, payload });
        done.add(row.id);
      }
    }
  }

  const reset = async () => {
    const ids = (await prisma.delivery.findMany({ where: ours, select: { id: true } })).map((d) => d.id);
    await prisma.$executeRawUnsafe(`DELETE FROM ${JOBS.JOBS_SCHEMA}.job WHERE data->'payload'->>'deliveryId' = ANY($1)`, ids);
    const sendIds = (await prisma.whatsAppSend.findMany({ where: { orgId: shop }, select: { id: true } })).map((s) => s.id);
    await prisma.$executeRawUnsafe(`DELETE FROM ${JOBS.JOBS_SCHEMA}.job WHERE data->'payload'->>'sendId' = ANY($1)`, sendIds);
    await prisma.notificationEvent.deleteMany({ where: ours });
    await prisma.whatsAppSend.deleteMany({ where: { orgId: shop } });
    await prisma.marketingTouch.deleteMany({ where: { orgId: shop } });
    await prisma.messagingSpend.deleteMany({ where: { orgId: shop } });
    await prisma.messagingSettings.deleteMany({ where: { orgId: shop } });
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ notificationsService: hub } = await import("@server/notifications/notifications.service"));
    ({ emailService } = await import("@server/notifications/email.service"));
    ({ messagingSettingsService: settings } = await import("@server/campaigns/messaging-settings.service"));
    ({ whatsAppSendService: sendService } = await import("@server/campaigns/whatsapp-send.service"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    ({ resolveJob } = await import("@server/shared/jobs/jobs.registry"));
    await import("@server/notifications/notifications.jobs");
    JOBS = await import("@server/shared/jobs/jobs.config");
    N = await import("@server/notifications/notification.types");
    K = await import("@server/notifications/notice.types");
    A = await import("@server/audience/consent.types");
    C = await import("@server/campaigns/campaigns.types");
    ({ orgId: shop, userId: actor } = await ensureFixtures());
    await approveTemplate(prisma, shop, C.ORDER_UPDATE_TEMPLATE, "EN", "UTILITY");
    vi.spyOn(emailService as unknown as { sendEmail: (o: Sent) => Promise<string | null> }, "sendEmail").mockImplementation(async (o) => {
      sends.push(o);
      return `provider-${sends.length}`;
    });
  });

  beforeEach(async () => {
    await reset();
    await settings.setLimit(shop, actor, null);
    await settings.setOrderUpdates(shop, actor, true);
    sends = [];
  });

  afterAll(async () => {
    await dropTemplates(prisma, shop, [C.ORDER_UPDATE_TEMPLATE, ...Object.values(C.ORDER_UPDATE_TEMPLATES)]);
    vi.restoreAllMocks();
    await reset();
    await prisma.adminLog.deleteMany({ where: { resourceId: shop, action: { startsWith: "MESSAGING_" } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.contact.deleteMany({ where: { orgId: shop, email: { startsWith: stamp } } });
  });

  it("sends an opted-in buyer confirmed, shipped and delivered on WhatsApp, and the receipt by email (spec A1, R4, R5)", async () => {
    const b = await buyer(true);
    await anOrderTold(b);
    await drain();

    expect(await byEvent(b.email)).toEqual(["booked_buyer whatsapp SENT", "confirmed whatsapp SENT", "delivered whatsapp SENT", "receipt email SENT"]);
    const waSends = await prisma.whatsAppSend.findMany({ where: { orgId: shop, contactId: b.contactId }, select: { purpose: true, templateName: true, state: true, values: true } });
    expect(waSends).toHaveLength(3);
    for (const s of waSends) {
      expect(s).toMatchObject({ purpose: C.SEND_PURPOSE.UTILITY, templateName: C.ORDER_UPDATE_TEMPLATE, state: C.WA_SEND_STATE.QUEUED });
      expect(s.values).toMatchObject({ customer_name: "Asha", product: b.code });
    }
    expect(sends.map((s) => s.to)).toEqual([b.email]);
    // A utility send never counts against how-often (R5); it does count toward spend, which the card reads (R1).
    expect(await prisma.marketingTouch.count({ where: { orgId: shop } })).toBe(0);
    expect(await sendService.orderUpdatesThisMonth(shop)).toEqual({ sent: 3, costPaise: 0 });
  });

  it("sends a buyer not opted in to WhatsApp every update by email; confirmed is the receipt (spec A2, Q8)", async () => {
    const b = await buyer(false);
    await anOrderTold(b);
    await drain();

    expect(await byEvent(b.email)).toEqual([
      "booked_buyer email SENT",
      `booked_buyer whatsapp SKIPPED ${N.MARKETING_SKIP.NOT_OPTED_IN}`,
      `confirmed whatsapp SKIPPED ${N.MARKETING_SKIP.NOT_OPTED_IN}`,
      "delivered email SENT",
      `delivered whatsapp SKIPPED ${N.MARKETING_SKIP.NOT_OPTED_IN}`,
      "receipt email SENT",
    ]);
    expect(sends.map((s) => s.to)).toEqual([b.email, b.email, b.email]);
    expect(await prisma.whatsAppSend.count({ where: { orgId: shop, state: { not: C.WA_SEND_STATE.SKIPPED } } })).toBe(0);
  });

  it("with the switch off, sends every update by email as before, with no WhatsApp step (D4)", async () => {
    await settings.setOrderUpdates(shop, actor, false);
    const b = await buyer(true);
    await anOrderTold(b);
    await drain();

    expect(await byEvent(b.email)).toEqual(["booked_buyer email SENT", "delivered email SENT", "receipt email SENT"]);
  });

  it("emails an update the shop turned off after it was written, and sends nothing on WhatsApp (D4)", async () => {
    const b = await buyer(true);
    await anOrderTold(b);
    await settings.setOrderUpdates(shop, actor, false);
    await drain();

    expect((await byEvent(b.email)).filter((e) => e.startsWith("delivered"))).toEqual(["delivered email SENT", `delivered whatsapp SKIPPED ${N.MARKETING_SKIP.NO_CHANNEL}`]);
    expect(await prisma.whatsAppSend.count({ where: { orgId: shop } })).toBe(0);
  });

  it("emails a shipped or delivered update not delivered on WhatsApp in 15 minutes, and nothing for one that was (spec A3)", async () => {
    const b = await buyer(true);
    await anOrderTold(b);
    await drain();
    sends = [];

    const checks = await prisma.$queryRawUnsafe<{ start_after: Date }[]>(
      `SELECT start_after FROM ${JOBS.JOBS_SCHEMA}.job WHERE data->>'type' = 'notify.wa-fallback' AND data->'payload'->>'deliveryId' = ANY($1)`,
      (await deliveries(b.email)).map((d) => d.id),
    );
    // Shipped and delivered are checked; confirmed has no email to fall to (Q8).
    expect(checks).toHaveLength(2);
    for (const c of checks) expect(c.start_after.getTime() - Date.now()).toBeGreaterThan(14 * 60 * 1000);

    // Meta delivered shipped; delivered is still on its way.
    const shipped = (await deliveries(b.email)).find((d) => d.eventKey.endsWith(K.NOTICE_KIND.BOOKED_BUYER))!;
    const sendOfShipped = await prisma.delivery.findUniqueOrThrow({ where: { id: shipped.id }, select: { providerId: true } });
    await prisma.whatsAppSend.update({ where: { id: sendOfShipped.providerId! }, data: { state: C.WA_SEND_STATE.DELIVERED } });

    await drain("notify.wa-fallback");
    await drain();

    expect(await byEvent(b.email)).toEqual([
      "booked_buyer whatsapp SENT",
      "confirmed whatsapp SENT",
      "delivered email SENT",
      "delivered whatsapp SENT",
      "receipt email SENT",
    ]);
    expect(sends.map((s) => s.to)).toEqual([b.email]);
  });

  it("says each event in its own starter once approved, and the generic one until then (Q12)", async () => {
    await approveTemplate(prisma, shop, C.ORDER_UPDATE_TEMPLATES.CONFIRMED, "EN", "UTILITY");
    await approveTemplate(prisma, shop, C.ORDER_UPDATE_TEMPLATES.SHIPPED, "EN", "UTILITY");
    await approveTemplate(prisma, shop, C.ORDER_UPDATE_TEMPLATES.DELIVERED, "EN", "MARKETING");
    try {
      const b = await buyer(true);
      const base = { orgId: shop, audience: N.NOTIFICATION_AUDIENCE.BUYER, recipientRef: b.email };
      const facts = { orderId: b.orderId, orderCode: b.code, parcelCode: `${b.code}-SH1`, orgId: shop, shopName: "Fixture shop", city: "Pune", since: new Date().toISOString() };
      await emit({ ...base, kind: N.ORDER_EVENT_KIND.CONFIRMED, facts: { orderId: b.orderId }, eventKey: `${stamp}:${b.orderId}:confirmed` });
      await emit({ ...base, kind: K.NOTICE_KIND.BOOKED_BUYER, facts: { ...facts, trackingUrl: "https://track.example.invalid/1" }, eventKey: `${stamp}:${b.orderId}:shipped` });
      // A second parcel booked with no tracking link has nothing for the shipped starter's link: generic.
      await emit({ ...base, kind: K.NOTICE_KIND.BOOKED_BUYER, facts: { ...facts, parcelCode: `${b.code}-SH2` }, eventKey: `${stamp}:${b.orderId}:untracked` });
      await emit({ ...base, kind: K.NOTICE_KIND.DELIVERED, facts, eventKey: `${stamp}:${b.orderId}:delivered` });
      await drain();

      const rows = await prisma.whatsAppSend.findMany({ where: { orgId: shop, contactId: b.contactId }, select: { templateName: true, values: true, idempotencyKey: true } });
      const byKind = async (suffix: string) => {
        const d = (await deliveries(b.email)).find((x) => x.eventKey.endsWith(`:${suffix}`) && x.channel === "whatsapp")!;
        return rows.find((r) => r.idempotencyKey === `delivery-${d.id}`)!;
      };
      expect(await byKind("confirmed")).toMatchObject({ templateName: C.ORDER_UPDATE_TEMPLATES.CONFIRMED, values: { order_code: b.code, shop_name: expect.any(String) } });
      expect(await byKind("shipped")).toMatchObject({ templateName: C.ORDER_UPDATE_TEMPLATES.SHIPPED, values: { order_code: b.code, shop_name: "Fixture shop", tracking_link: "https://track.example.invalid/1" } });
      expect(await byKind("untracked")).toMatchObject({ templateName: C.ORDER_UPDATE_TEMPLATE, values: { product: b.code } });
      // Delivered's own starter Meta approved as marketing: the generic one says it at utility's price.
      expect(await byKind("delivered")).toMatchObject({ templateName: C.ORDER_UPDATE_TEMPLATE, values: { customer_name: "Asha", product: b.code } });
    } finally {
      await dropTemplates(prisma, shop, [C.ORDER_UPDATE_TEMPLATES.CONFIRMED, C.ORDER_UPDATE_TEMPLATES.SHIPPED, C.ORDER_UPDATE_TEMPLATES.DELIVERED]);
    }
  });

  it("sends cancelled and refund started on WhatsApp too, falling to their emails when not delivered (owner, Q13)", async () => {
    await approveTemplate(prisma, shop, C.ORDER_UPDATE_TEMPLATES.CANCELLED, "EN", "UTILITY");
    try {
      const b = await buyer(true);
      const base = { orgId: shop, audience: N.NOTIFICATION_AUDIENCE.BUYER, recipientRef: b.email };
      const facts = { orderId: b.orderId, orderCode: b.code, parcelCode: `${b.code}-SH1`, orgId: shop, shopName: "Fixture shop", city: "Pune", since: new Date().toISOString(), refundPaise: 10_000 };
      await emit({ ...base, kind: K.NOTICE_KIND.CANCELLED_BUYER, facts, eventKey: `${stamp}:${b.orderId}:${K.NOTICE_KIND.CANCELLED_BUYER}` });
      await emit({ ...base, kind: K.NOTICE_KIND.REFUND_STARTED_BUYER, facts, eventKey: `${stamp}:${b.orderId}:${K.NOTICE_KIND.REFUND_STARTED_BUYER}` });
      await drain();

      expect(await byEvent(b.email)).toEqual(["cancelled_buyer whatsapp SENT", "refund_started_buyer whatsapp SENT"]);
      const names = (await prisma.whatsAppSend.findMany({ where: { orgId: shop, contactId: b.contactId }, select: { templateName: true } })).map((r) => r.templateName).sort();
      expect(names).toEqual([C.ORDER_UPDATE_TEMPLATES.CANCELLED, C.ORDER_UPDATE_TEMPLATE].sort());
      expect(sends).toHaveLength(0);

      // Neither delivered in 15 minutes: each email follows.
      await drain("notify.wa-fallback");
      await drain();
      expect(await byEvent(b.email)).toEqual(["cancelled_buyer email SENT", "cancelled_buyer whatsapp SENT", "refund_started_buyer email SENT", "refund_started_buyer whatsapp SENT"]);
    } finally {
      await dropTemplates(prisma, shop, [C.ORDER_UPDATE_TEMPLATES.CANCELLED]);
    }
  });

  it("shows the card as not connected, and refuses turning it on, until WhatsApp is connected (R1, ux: Not connected)", async () => {
    const { orderUpdatesService } = await import("@server/campaigns/order-updates.service");
    // The fixture shop shares its connections with other files: never removed here, so it must start without WhatsApp.
    expect(await prisma.channelConnection.count({ where: { orgId: shop, channel: "whatsapp", state: "CONNECTED" } })).toBe(0);
    expect((await orderUpdatesService.card(shop)).state).toBe(C.ORDER_UPDATES_STATE.NOT_CONNECTED);
    await expect(orderUpdatesService.set(shop, actor, true)).rejects.toThrow(C.CAMPAIGNS_COPY.orderUpdatesNotConnected);
    expect((await orderUpdatesService.set(shop, actor, false)).state).toBe(C.ORDER_UPDATES_STATE.NOT_CONNECTED);
  });

  it("sends an update by email when WhatsApp is held at the shop's spending limit (ux: At the spending limit)", async () => {
    await settings.setLimit(shop, actor, 10_000);
    await prisma.messagingSpend.create({ data: { orgId: shop, month: new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 7), spentPaise: 10_000 } });
    const b = await buyer(true);
    await emit({
      kind: K.NOTICE_KIND.DELIVERED, orgId: shop, audience: N.NOTIFICATION_AUDIENCE.BUYER, recipientRef: b.email, eventKey: `${stamp}:${b.orderId}:held`,
      facts: { orderId: b.orderId, orderCode: b.code, parcelCode: `${b.code}-SH1`, orgId: shop, shopName: "Fixture shop", city: "Pune", since: new Date().toISOString() },
    });
    await drain();

    expect(await byEvent(b.email)).toEqual(["held email SENT", `held whatsapp SKIPPED ${N.MARKETING_SKIP.SPEND_LIMIT}`]);
    expect(await prisma.whatsAppSend.findMany({ where: { orgId: shop }, select: { state: true } })).toEqual([{ state: C.WA_SEND_STATE.SKIPPED }]);
  });
});
