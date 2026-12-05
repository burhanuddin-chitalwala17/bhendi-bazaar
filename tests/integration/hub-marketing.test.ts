/**
 * notification-hub/hub-marketing unit 1 against a real schema: a marketing event tries WhatsApp through campaigns'
 * door, falls to email, and both count against the shop's one how-often rule (D1, D2, D4; spec A1–A3).
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { approveTemplate, dropTemplates } from "../helpers/whatsapp-templates";

const DAY_MS = 24 * 60 * 60 * 1000;

type Sent = { to: string; subject: string; html: string; idempotencyKey?: string; headers?: Record<string, string> };

describe.skipIf(!isDisposableDb)("hub marketing: WhatsApp, else email, inside the how-often rule (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let hub: typeof import("@server/notifications/notifications.service").notificationsService;
  let emailService: typeof import("@server/notifications/email.service").emailService;
  let messages: typeof import("@server/notifications/marketing-messages").marketingMessages;
  let settings: typeof import("@server/campaigns/messaging-settings.service").messagingSettingsService;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let resolveJob: typeof import("@server/shared/jobs/jobs.registry").resolveJob;
  let JOBS: typeof import("@server/shared/jobs/jobs.config");
  let N: typeof import("@server/notifications/notification.types");
  let A: typeof import("@server/audience/consent.types");
  let C: typeof import("@server/campaigns/campaigns.types");

  const stamp = `hm${Date.now().toString(36)}`;
  let shop: string;
  let actor: string;
  let n = 0;
  let sends: Sent[] = [];
  let restoreWords: () => void = () => undefined;
  let saying = true;

  const optIn = (contactId: string, channel: "WHATSAPP" | "EMAIL") =>
    audience.recordOptIn({ sender: shop, contactId, channel: A.CONSENT_CHANNEL[channel], source: A.CONSENT_SOURCE.CHECKOUT_BOX, evidence: { orderId: `${stamp}-${++n}` } });

  const buyer = async (channels: ("WHATSAPP" | "EMAIL")[]) => {
    n += 1;
    const c = await prisma.contact.create({
      data: { orgId: shop, phoneE164: `+9196${String(Date.now()).slice(-6)}${String(n).padStart(2, "0")}`, email: `${stamp}-${n}@example.invalid`, source: A.CONTACT_SOURCE.ORDER },
      select: { id: true, email: true },
    });
    for (const channel of channels) await optIn(c.id, channel);
    return { id: c.id, email: c.email as string };
  };

  const alert = (contactId: string) =>
    prisma.$transaction((tx) =>
      hub.emit(tx, {
        kind: N.MARKETING_KIND.PRICE_DROPPED,
        orgId: shop,
        audience: N.NOTIFICATION_AUDIENCE.BUYER,
        recipientRef: contactId,
        facts: { productId: `p-${++n}` },
        eventKey: `${stamp}:price-dropped:${n}`,
      }),
    );

  const ours = { eventKey: { startsWith: stamp } };
  const deliveries = (contactId: string) =>
    prisma.delivery.findMany({ where: { ...ours, recipientId: contactId }, orderBy: { at: "asc" }, select: { id: true, channel: true, state: true, reason: true, eventKey: true } });

  /** Run every queued delivery job as the worker would, each twice, until none is new: a fallback queues its own. */
  async function drain(): Promise<void> {
    const done = new Set<string>();
    for (;;) {
      const ids = (await prisma.delivery.findMany({ where: ours, select: { id: true } })).map((d) => d.id);
      const rows = (
        await prisma.$queryRawUnsafe<{ id: string; data: unknown }[]>(
          `SELECT id::text, data FROM ${JOBS.JOBS_SCHEMA}.job WHERE name = $1 AND data->'payload'->>'deliveryId' = ANY($2)`,
          JOBS.JOBS_QUEUE,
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
    ({ marketingMessages: messages } = await import("@server/notifications/marketing-messages"));
    ({ messagingSettingsService: settings } = await import("@server/campaigns/messaging-settings.service"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    ({ resolveJob } = await import("@server/shared/jobs/jobs.registry"));
    await import("@server/notifications/notifications.jobs");
    JOBS = await import("@server/shared/jobs/jobs.config");
    N = await import("@server/notifications/notification.types");
    A = await import("@server/audience/consent.types");
    C = await import("@server/campaigns/campaigns.types");
    ({ orgId: shop, userId: actor } = await ensureFixtures());
    await approveTemplate(prisma, shop, "price_drop");
    restoreWords = messages.use(N.MARKETING_KIND.PRICE_DROPPED, async ({ facts }) =>
      saying
        ? {
            whatsApp: { template: { name: "price_drop", language: C.TEMPLATE_LANGUAGE.EN }, values: { product: facts.productId } },
            email: { subject: "Price dropped", html: `<p>${facts.productId}</p>` },
          }
        : null,
    );
    vi.spyOn(emailService as unknown as { sendEmail: (o: Sent) => Promise<string | null> }, "sendEmail").mockImplementation(async (o) => {
      sends.push(o);
      return `provider-${sends.length}`;
    });
  });

  beforeEach(async () => {
    await reset();
    await settings.setLimit(shop, actor, null);
    sends = [];
    saying = true;
  });

  afterAll(async () => {
    await dropTemplates(prisma, shop, ["price_drop"]);
    vi.restoreAllMocks();
    restoreWords();
    await reset();
    await prisma.adminLog.deleteMany({ where: { resourceId: shop, action: { startsWith: "MESSAGING_" } } });
    await prisma.contact.deleteMany({ where: { orgId: shop, email: { startsWith: stamp } } });
  });

  it("sends a buyer opted in to both a price-drop alert on WhatsApp only (spec A1)", async () => {
    const b = await buyer(["WHATSAPP", "EMAIL"]);
    await alert(b.id);
    await drain();

    expect(await deliveries(b.id)).toMatchObject([{ channel: N.DELIVERY_CHANNEL.WHATSAPP, state: N.DELIVERY_STATE.SENT }]);
    expect(await prisma.whatsAppSend.findMany({ where: { orgId: shop, contactId: b.id }, select: { state: true, purpose: true } })).toEqual([
      { state: C.WA_SEND_STATE.QUEUED, purpose: C.SEND_PURPOSE.MARKETING },
    ]);
    expect(sends).toHaveLength(0);
  });

  it("sends a buyer opted in to email only the alert by email, once (spec A2)", async () => {
    const b = await buyer(["EMAIL"]);
    await alert(b.id);
    await drain();

    expect(await deliveries(b.id)).toMatchObject([
      { channel: N.DELIVERY_CHANNEL.WHATSAPP, state: N.DELIVERY_STATE.SKIPPED, reason: N.MARKETING_SKIP.NOT_OPTED_IN },
      { channel: N.DELIVERY_CHANNEL.EMAIL, state: N.DELIVERY_STATE.SENT },
    ]);
    expect(sends.map((s) => s.to)).toEqual([b.email]);
    expect(await prisma.marketingTouch.findMany({ where: { orgId: shop, contactId: b.id }, select: { channel: true } })).toEqual([{ channel: C.TOUCH_CHANNEL.EMAIL }]);
  });

  it("skips a second alert the same day under the default rule, recorded as over the limit, on either channel (spec A3)", async () => {
    const both = await buyer(["WHATSAPP", "EMAIL"]);
    const emailOnly = await buyer(["EMAIL"]);
    for (const b of [both, emailOnly]) {
      await alert(b.id);
      await drain();
      await alert(b.id);
      await drain();
    }

    const second = async (id: string) => (await deliveries(id)).filter((d) => d.state === N.DELIVERY_STATE.SKIPPED && d.reason === N.MARKETING_SKIP.OVER_LIMIT);
    expect(await second(both.id)).toHaveLength(1);
    expect(await second(emailOnly.id)).toHaveLength(1);
    expect(sends.map((s) => s.to)).toEqual([emailOnly.email]);
    expect(await prisma.marketingTouch.count({ where: { orgId: shop, contactId: { in: [both.id, emailOnly.id] } } })).toBe(2);
  });

  it("lets one of two alerts through when they race for the last allowed message (hazard: two alerts at once)", async () => {
    const b = await buyer(["EMAIL"]);
    await alert(b.id);
    await alert(b.id);
    const whatsApp = (await deliveries(b.id)).map((d) => d.id);
    await Promise.all(whatsApp.map((id) => hub.deliver(id)));
    const emails = (await deliveries(b.id)).filter((d) => d.channel === N.DELIVERY_CHANNEL.EMAIL).map((d) => d.id);
    await Promise.all(emails.map((id) => hub.deliver(id)));

    const states = (await deliveries(b.id)).filter((d) => d.channel === N.DELIVERY_CHANNEL.EMAIL).map((d) => `${d.state}:${d.reason ?? ""}`).sort();
    expect(states).toEqual([`${N.DELIVERY_STATE.SENT}:`, `${N.DELIVERY_STATE.SKIPPED}:${N.MARKETING_SKIP.OVER_LIMIT}`]);
    expect(sends).toHaveLength(1);
  });

  it("sends by email when WhatsApp is held at the spending limit, and withdraws the held send so it never doubles (D1)", async () => {
    await settings.setLimit(shop, actor, 10_000);
    const { istMonth } = await import("@server/campaigns/messaging-rules");
    const month = istMonth(new Date());
    await prisma.messagingSpend.create({ data: { orgId: shop, month, spentPaise: 10_000 } });
    const b = await buyer(["WHATSAPP", "EMAIL"]);
    await alert(b.id);
    await drain();

    expect(await deliveries(b.id)).toMatchObject([
      { channel: N.DELIVERY_CHANNEL.WHATSAPP, state: N.DELIVERY_STATE.SKIPPED, reason: N.MARKETING_SKIP.SPEND_LIMIT },
      { channel: N.DELIVERY_CHANNEL.EMAIL, state: N.DELIVERY_STATE.SENT },
    ]);
    expect(await prisma.whatsAppSend.findMany({ where: { orgId: shop, contactId: b.id }, select: { state: true, reason: true } })).toEqual([
      { state: C.WA_SEND_STATE.SKIPPED, reason: C.SKIP_REASON.FELL_TO_EMAIL },
    ]);
    expect(sends.map((s) => s.to)).toEqual([b.email]);
  });

  it("keeps a held send for Send held when the buyer has no email consent, so the alert is not lost (D1, Q3)", async () => {
    await settings.setLimit(shop, actor, 10_000);
    const { istMonth } = await import("@server/campaigns/messaging-rules");
    await prisma.messagingSpend.create({ data: { orgId: shop, month: istMonth(new Date()), spentPaise: 10_000 } });
    const b = await buyer(["WHATSAPP"]);
    await alert(b.id);
    await drain();

    expect(await deliveries(b.id)).toMatchObject([{ channel: N.DELIVERY_CHANNEL.WHATSAPP, state: N.DELIVERY_STATE.SKIPPED, reason: N.MARKETING_SKIP.SPEND_LIMIT }]);
    expect(await prisma.whatsAppSend.findMany({ where: { orgId: shop, contactId: b.id }, select: { state: true } })).toEqual([{ state: C.WA_SEND_STATE.HELD }]);
    expect(sends).toHaveLength(0);
  });

  it("sends by email to a buyer who stopped WhatsApp but is opted in to email (Q3)", async () => {
    const b = await buyer(["WHATSAPP", "EMAIL"]);
    await audience.recordStop({ sender: shop, contactId: b.id, channel: A.CONSENT_CHANNEL.WHATSAPP, source: A.CONSENT_SOURCE.CHAT_KEYWORD, evidence: { messageId: `${stamp}-stop` } });
    await alert(b.id);
    await drain();

    expect(await deliveries(b.id)).toMatchObject([
      { channel: N.DELIVERY_CHANNEL.WHATSAPP, reason: N.MARKETING_SKIP.STOPPED },
      { channel: N.DELIVERY_CHANNEL.EMAIL, state: N.DELIVERY_STATE.SENT },
    ]);
  });

  it("sends a retried email once it failed, counting one touch, never over the limit by its own first try (D2)", async () => {
    const b = await buyer(["EMAIL"]);
    await alert(b.id);
    const [whatsApp] = await deliveries(b.id);
    await hub.deliver(whatsApp.id);
    const email = (await deliveries(b.id)).find((d) => d.channel === N.DELIVERY_CHANNEL.EMAIL)!;
    const send = emailService as unknown as { sendEmail: (o: Sent) => Promise<string | null> };
    vi.mocked(send.sendEmail).mockRejectedValueOnce(new Error("provider down"));
    await expect(hub.deliver(email.id)).rejects.toThrow("provider down");
    await hub.deliver(email.id);

    expect((await deliveries(b.id)).find((d) => d.id === email.id)).toMatchObject({ state: N.DELIVERY_STATE.SENT });
    expect(sends.map((s) => s.to)).toEqual([b.email]);
    expect(await prisma.marketingTouch.count({ where: { orgId: shop, contactId: b.id } })).toBe(1);
  });

  it("skips a buyer opted in nowhere with the reason, and counts nothing (R5)", async () => {
    const b = await buyer([]);
    await alert(b.id);
    await drain();

    expect(await deliveries(b.id)).toMatchObject([
      { channel: N.DELIVERY_CHANNEL.WHATSAPP, state: N.DELIVERY_STATE.SKIPPED, reason: N.MARKETING_SKIP.NOT_OPTED_IN },
      { channel: N.DELIVERY_CHANNEL.EMAIL, state: N.DELIVERY_STATE.SKIPPED, reason: N.MARKETING_SKIP.NOT_OPTED_IN },
    ]);
    expect(await prisma.marketingTouch.count({ where: { orgId: shop, contactId: b.id } })).toBe(0);
  });

  it("skips an alert its owner no longer has words for, counting nothing (R5)", async () => {
    const b = await buyer(["WHATSAPP", "EMAIL"]);
    saying = false;
    await alert(b.id);
    await drain();

    expect(await deliveries(b.id)).toMatchObject([{ channel: N.DELIVERY_CHANNEL.WHATSAPP, state: N.DELIVERY_STATE.SKIPPED, reason: N.MARKETING_SKIP.NO_MESSAGE }]);
    expect(await prisma.whatsAppSend.count({ where: { orgId: shop, contactId: b.id } })).toBe(0);
    expect(await prisma.marketingTouch.count({ where: { orgId: shop, contactId: b.id } })).toBe(0);
  });
  describe("unsubscribe (D3, spec A4)", () => {
    const consentOf = (contactId: string, sender: string, channel: "WHATSAPP" | "EMAIL") =>
      prisma.consent.findUnique({ where: { contactId_sender_channel: { contactId, sender, channel } }, select: { state: true } }).then((c) => c?.state ?? null);
    const params = (token: string) => ({ params: Promise.resolve({ token }) });
    const oneClick = (token: string) =>
      new Request(`http://localhost/api/unsubscribe/${token}`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "List-Unsubscribe=One-Click",
      });
    const linkOf = (sent: Sent) => decodeURIComponent(/\/unsubscribe\/([^"<>\s]+)/.exec(sent.html)![1]);

    async function emailed() {
      const b = await buyer(["WHATSAPP", "EMAIL"]);
      await audience.recordStop({ sender: shop, contactId: b.id, channel: A.CONSENT_CHANNEL.WHATSAPP, source: A.CONSENT_SOURCE.CHAT_KEYWORD, evidence: { messageId: `${stamp}-${++n}` } });
      await audience.recordOptIn({ sender: A.PLATFORM_SENDER, contactId: b.id, channel: A.CONSENT_CHANNEL.EMAIL, source: A.CONSENT_SOURCE.CHECKOUT_BOX, evidence: { orderId: `${stamp}-${++n}` } });
      await alert(b.id);
      await drain();
      return { b, sent: sends.at(-1)! };
    }

    it("carries List-Unsubscribe with a mailto and a one-click URL, and a footer link to the page (spec A4)", async () => {
      const { sent } = await emailed();
      const header = sent.headers?.["List-Unsubscribe"] ?? "";
      expect(header).toMatch(/^<mailto:[^>]+>, <https?:\/\/[^>]+\/api\/unsubscribe\/[^>]+>$/);
      expect(sent.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
      expect(sent.html).toContain("Unsubscribe");
      expect(sent.html).toMatch(/href="https?:\/\/[^"]+\/unsubscribe\/[^"]+"/);
    });

    it("stops that shop's email in one POST, leaving its WhatsApp and every other sender untouched (spec A4)", async () => {
      const { b, sent } = await emailed();
      await audience.recordOptIn({ sender: shop, contactId: b.id, channel: A.CONSENT_CHANNEL.WHATSAPP, source: A.CONSENT_SOURCE.CHECKOUT_BOX, evidence: { orderId: `${stamp}-${++n}` } });
      const route = await import("@/app/api/unsubscribe/[token]/route");
      const token = linkOf(sent);

      expect((await route.POST(oneClick(token), params(token))).status).toBe(200);
      expect((await route.POST(oneClick(token), params(token))).status).toBe(200);
      expect(await consentOf(b.id, shop, "EMAIL")).toBe(A.CONSENT_STATE.STOPPED);
      expect(await consentOf(b.id, shop, "WHATSAPP")).toBe(A.CONSENT_STATE.OPTED_IN);
      expect(await consentOf(b.id, A.PLATFORM_SENDER, "EMAIL")).toBe(A.CONSENT_STATE.OPTED_IN);
      const [last] = await audience.history(shop, b.id, 1);
      expect(last).toMatchObject({ channel: "EMAIL", change: "STOP", source: A.CONSENT_SOURCE.EMAIL_LINK });
    });

    it("stops on opening the page too, and says the same thing when already stopped (spec A4, ux: Already unsubscribed)", async () => {
      const { b, sent } = await emailed();
      const { unsubscribeService } = await import("@server/notifications/unsubscribe.service");
      const first = await unsubscribeService.stop(linkOf(sent));
      const again = await unsubscribeService.stop(linkOf(sent));
      expect(first).toMatchObject({ shopName: expect.any(String) });
      expect(again).toEqual(first);
      expect(await consentOf(b.id, shop, "EMAIL")).toBe(A.CONSENT_STATE.STOPPED);
    });

    it("refuses an altered link, changing nothing (spec A4, ux: Altered link)", async () => {
      const { b, sent } = await emailed();
      const route = await import("@/app/api/unsubscribe/[token]/route");
      const { unsubscribeService } = await import("@server/notifications/unsubscribe.service");
      const token = linkOf(sent);
      const altered = `${token.slice(0, 5)}${token[5] === "A" ? "B" : "A"}${token.slice(6)}`;

      expect((await route.POST(oneClick(altered), params(altered))).status).toBe(400);
      expect(await unsubscribeService.stop(altered)).toBeNull();
      expect(await consentOf(b.id, shop, "EMAIL")).toBe(A.CONSENT_STATE.OPTED_IN);
    });

    it("undoes within 30 days, recorded as an opt-in from the link with evidence undo (D3, ux: Undone)", async () => {
      const { b, sent } = await emailed();
      const undoRoute = await import("@/app/api/unsubscribe-undo/[token]/route");
      const { unsubscribeService } = await import("@server/notifications/unsubscribe.service");
      const token = linkOf(sent);
      await unsubscribeService.stop(token);

      const res = await undoRoute.POST(new Request(`http://localhost/api/unsubscribe-undo/${token}`, { method: "POST" }), params(token));
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toContain(`/unsubscribe/${token}/undone`);
      expect(await consentOf(b.id, shop, "EMAIL")).toBe(A.CONSENT_STATE.OPTED_IN);
      const [last] = await audience.history(shop, b.id, 1);
      expect(last).toMatchObject({ change: "OPT_IN", source: A.CONSENT_SOURCE.EMAIL_LINK, evidence: { undo: true } });
    });

    it("refuses Undo after 30 days, or when the stop did not come from the link (D3, Q4)", async () => {
      const { b, sent } = await emailed();
      const { unsubscribeService } = await import("@server/notifications/unsubscribe.service");
      const token = linkOf(sent);
      await unsubscribeService.stop(token);
      const later = new Date(Date.now() + 31 * DAY_MS);
      expect(await unsubscribeService.undo(token, later)).toBeNull();
      expect(await consentOf(b.id, shop, "EMAIL")).toBe(A.CONSENT_STATE.STOPPED);

      await audience.recordOptIn({ sender: shop, contactId: b.id, channel: A.CONSENT_CHANNEL.EMAIL, source: A.CONSENT_SOURCE.CHECKOUT_BOX, evidence: { orderId: `${stamp}-${++n}` } });
      await audience.recordStop({ sender: shop, contactId: b.id, channel: A.CONSENT_CHANNEL.EMAIL, source: A.CONSENT_SOURCE.CHAT_KEYWORD, evidence: { messageId: `${stamp}-${++n}` } });
      expect(await unsubscribeService.undo(token)).toBeNull();
      expect(await consentOf(b.id, shop, "EMAIL")).toBe(A.CONSENT_STATE.STOPPED);
    });
  });
});
