/**
 * A template from a WhatsApp thread against a real database (social-selling/inbox-whatsapp unit 2): after the
 * 24 hours only a template goes, through campaigns' door, counted against the spend limit; its statuses come
 * back to the thread; a refusal says why. Nothing leaves: no worker runs campaigns' send job here.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isDisposableDb } from "../helpers/test-db";
import { approveTemplate } from "../helpers/whatsapp-templates";
import type { SocialFact } from "@server/shared/social-events/facts";

const RUN = Date.now();

/** A row this suite wrote itself, read back. */
function must<T>(row: T | null): T {
  expect(row).not.toBeNull();
  return row as T;
}
const PHONE_ID = `PNS-${RUN}`;
const HOUR = 3_600_000;

describe.skipIf(!isDisposableDb)("templates from a WhatsApp thread (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let send: typeof import("@server/inbox/inbox-send.service").inboxSendService;
  let templates: typeof import("@server/inbox/inbox-template.service").inboxTemplates;
  let read: typeof import("@server/inbox/inbox-read.service").inboxRead;
  let orgId = "";
  let wa = "";
  let memberId = "";
  let n = 0;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ inboxSendService: send } = await import("@server/inbox/inbox-send.service"));
    ({ inboxRead: read } = await import("@server/inbox/inbox-read.service"));
    ({ inboxTemplates: templates } = await import("@server/inbox/inbox-template.service"));
    await import("@server/inbox/inbox.sinks");
    orgId = (await prisma.org.create({ data: { code: `IWS-${RUN}`, handle: `iws${RUN}`, name: "Noor Boutique", email: `iws-${RUN}@example.invalid` }, select: { id: true } })).id;
    wa = (
      await prisma.channelConnection.create({
        data: { orgId, channel: "whatsapp", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `WABA-S-${RUN}`, externalPhoneId: PHONE_ID },
        select: { id: true },
      })
    ).id;
    memberId = (await prisma.user.create({ data: { email: `iws-member-${RUN}@example.invalid`, name: "Farida" }, select: { id: true } })).id;
    await prisma.whatsAppTemplate.create({
      data: { orgId, name: "bb_hello", language: "EN", category: "UTILITY", status: "APPROVED", content: { header: null, body: "Hi {{CUSTOMER_NAME}}, {{SHOP_NAME}} here.", footer: null, buttons: [] } },
    });
    // A blank a chat cannot fill keeps a template out of the picker (Q13).
    await approveTemplate(prisma as never, orgId, "bb_offer");
    await prisma.whatsAppTemplate.update({ where: { orgId_name_language: { orgId, name: "bb_offer", language: "EN" } }, data: { content: { header: null, body: "{{PRODUCT}} is back, {{CUSTOMER_NAME}}!", footer: null, buttons: [] } } });
    await prisma.messagingSettings.create({ data: { orgId, limitPaise: 100_000, limitSetAt: new Date(), hours: {} } });
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = $1`, orgId);
    await prisma.whatsAppSend.deleteMany({ where: { orgId } });
    await prisma.messagingSpend.deleteMany({ where: { orgId } });
    await prisma.conversation.deleteMany({ where: { orgId } });
    await prisma.contact.deleteMany({ where: { orgId } });
    await prisma.channelConnection.deleteMany({ where: { orgId } });
    await prisma.orgDataKey.deleteMany({ where: { orgId } });
    await prisma.org.deleteMany({ where: { id: orgId } });
    await prisma.user.deleteMany({ where: { id: memberId } });
  });

  async function hand(facts: SocialFact[]) {
    const { sinksFor } = await import("@server/shared/social-events/sinks");
    for (const fact of facts) for (const sink of sinksFor(fact.kind).filter((s) => s.name.startsWith("inbox."))) await sink.handle([fact] as never);
  }

  /** A buyer who wrote `hoursAgo` hours back, optionally a contact who agreed to WhatsApp messages. */
  async function buyer(hoursAgo: number, contact: "opted" | "none" = "opted") {
    const { splitWebhook } = await import("@server/channels/providers/meta/webhook-split");
    const { translateEvent } = await import("@server/channels/providers/meta/translate");
    const digits = `9198${String(RUN).slice(-6)}${String(++n).padStart(2, "0")}`;
    const at = Math.floor((Date.now() - hoursAgo * HOUR) / 1000);
    const body = {
      object: "whatsapp_business_account",
      entry: [{ id: `WABA-S-${RUN}`, changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: PHONE_ID }, contacts: [{ profile: { name: "Ayesha" }, wa_id: digits }], messages: [{ id: `wamid.in-${RUN}-${n}`, from: digits, timestamp: String(at), type: "text", text: { body: "Is it in M?" } }] } }] }],
    };
    const items = splitWebhook("whatsapp", body, new Date()) ?? [];
    await hand(items.flatMap((item) => translateEvent({ key: item.dedupeKey, connectionId: wa, product: item.product, field: item.field, occurredAt: item.occurredAt, payload: item.payload })));
    const conversation = must(await prisma.conversation.findUnique({ where: { orgId_platform_threadKey: { orgId, platform: "whatsapp", threadKey: `dm:+${digits}` } }, select: { id: true } }));
    if (contact === "opted") {
      const { audienceService } = await import("@server/audience/audience.service");
      const A = await import("@server/audience/consent.types");
      const c = await prisma.contact.create({ data: { orgId, phoneE164: `+${digits}`, source: A.CONTACT_SOURCE.ORDER }, select: { id: true } });
      await audienceService.recordOptIn({ sender: orgId, contactId: c.id, channel: A.CONSENT_CHANNEL.WHATSAPP, source: A.CONSENT_SOURCE.CHECKOUT_BOX, evidence: { orderId: `iws-${RUN}-${n}` } });
    }
    return conversation.id;
  }

  const status = (callbackRef: string, s: "sent" | "delivered" | "read" | "failed"): SocialFact =>
    ({
      kind: "message-status",
      key: `st-${randomUUID()}`,
      connectionId: wa,
      platform: "whatsapp",
      occurredAt: new Date(),
      messageId: `wamid.out-${callbackRef}`,
      status: s,
      recipientKey: null,
      callbackRef,
      errorCode: null,
      pricingCategory: null,
      billable: null,
      windowClosesAt: null,
    }) as never;

  it("after 24 hours the box offers templates with their cost, filled with the buyer's and the shop's names (spec A3)", async () => {
    const id = await buyer(30);
    const thread = await read.thread(orgId, id);
    expect(thread.conversation.reply.state).toBe("template_only");
    expect(thread.conversation.actions).toContain("send_template");
    const choices = await templates.choices(orgId, id);
    expect(choices.map((c) => c.name)).toEqual(["bb_hello"]);
    expect(choices[0]).toMatchObject({ preview: "Hi Ayesha, Noor Boutique here.", values: { customer_name: "Ayesha", shop_name: "Noor Boutique" } });
    expect(choices[0].pricePaise).toBeGreaterThan(0);
  });

  it("a template sent goes through campaigns' door and counts against the spend limit; its statuses reach the bubble (spec A3, A2)", async () => {
    const id = await buyer(30);
    const [choice] = await templates.choices(orgId, id);
    const clientId = randomUUID();
    const sent = await templates.send(orgId, memberId, id, { clientId, templateId: choice.id });
    expect(sent).toMatchObject({ message: { state: "QUEUED" }, errorCode: null });

    const row = must(await prisma.message.findUnique({ where: { id: sent.message.id } }));
    expect(row).toMatchObject({ kind: "TEMPLATE", author: "MEMBER", direction: "OUT", memberId });
    const { seal } = await import("@server/shared/seal/seal");
    expect(await seal.open({ orgId, table: "Message", rowId: row.id }, row.bodySealed!)).toBe("Hi Ayesha, Noor Boutique here.");
    const waSend = must(await prisma.whatsAppSend.findUnique({ where: { id: row.templateSendId! } }));
    expect(waSend).toMatchObject({ state: "QUEUED", purpose: "UTILITY", estimatePaise: choice.pricePaise });
    const spend = await prisma.messagingSpend.findFirst({ where: { orgId } });
    expect(spend?.reservedPaise).toBeGreaterThanOrEqual(choice.pricePaise);

    // A double tap answers the first and sends nothing more.
    expect((await templates.send(orgId, memberId, id, { clientId, templateId: choice.id })).message.id).toBe(row.id);
    expect(await prisma.whatsAppSend.count({ where: { orgId, sourceRef: `inbox:${id}` } })).toBe(1);

    await hand([status(waSend.id, "delivered")]);
    await hand([status(waSend.id, "sent")]);
    expect((must(await prisma.message.findUnique({ where: { id: row.id } }))).state).toBe("DELIVERED");
    await hand([status(waSend.id, "read")]);
    expect((must(await prisma.message.findUnique({ where: { id: row.id } }))).state).toBe("READ");
  });

  it("a send over the spend limit is not sent, says why, and is never tried again as free words (spec A6)", async () => {
    // This month's spend is already at the limit (the send above reserved this month's row).
    const reservedPaise = (await prisma.messagingSpend.findFirst({ where: { orgId } }))?.reservedPaise ?? 0;
    await prisma.messagingSpend.updateMany({ where: { orgId }, data: { reservedPaise: 100_000 } });
    try {
      const id = await buyer(30);
      const [choice] = await templates.choices(orgId, id);
      const sent = await templates.send(orgId, memberId, id, { clientId: randomUUID(), templateId: choice.id });
      expect(sent).toMatchObject({ message: { state: "FAILED" }, errorCode: "LIMIT" });
      // Withdrawn at campaigns, so raising the limit later never sends it behind the member's back.
      expect(await prisma.whatsAppSend.count({ where: { orgId, sourceRef: `inbox:${id}`, state: "HELD" } })).toBe(0);
      expect((await read.thread(orgId, id)).messages.at(-1)).toMatchObject({ state: "FAILED", errorCode: "LIMIT" });
      await expect(send.retry(orgId, sent.message.id)).rejects.toThrow(/choose it again/);
    } finally {
      await prisma.messagingSpend.updateMany({ where: { orgId }, data: { reservedPaise } });
    }
  });

  it("a buyer the shop holds no contact for is refused as not agreed, and no contact is made (Q13)", async () => {
    const id = await buyer(30, "none");
    const [choice] = await templates.choices(orgId, id);
    const sent = await templates.send(orgId, memberId, id, { clientId: randomUUID(), templateId: choice.id });
    expect(sent).toMatchObject({ message: { state: "FAILED" }, errorCode: "NOT_OPTED_IN" });
    expect(await prisma.whatsAppSend.count({ where: { orgId, sourceRef: `inbox:${id}` } })).toBe(0);
  });

  it("a status carrying our row id raises a reply whose answer never came back (D2)", async () => {
    const id = await buyer(1);
    expect((await read.thread(orgId, id)).conversation.reply.state).toBe("open");
    const row = await prisma.message.create({
      data: { conversationId: id, orgId, direction: "OUT", author: "MEMBER", kind: "TEXT", dedupeKey: `iws-unc-${RUN}`, state: "UNCERTAIN", sentAt: new Date() },
    });
    await hand([status(row.id, "delivered")]);
    expect(must(await prisma.message.findUnique({ where: { id: row.id } }))).toMatchObject({ state: "DELIVERED", platformMessageId: `wamid.out-${row.id}` });
  });

  it("refuses a template the thread cannot send", async () => {
    const id = await buyer(30);
    const offer = must(await prisma.whatsAppTemplate.findUnique({ where: { orgId_name_language: { orgId, name: "bb_offer", language: "EN" } } }));
    await expect(templates.send(orgId, memberId, id, { clientId: randomUUID(), templateId: offer.id })).rejects.toThrow(/Choose another/);
  });
});
