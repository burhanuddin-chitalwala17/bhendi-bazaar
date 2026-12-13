/**
 * Instagram's echo of what we sent (inbox-instagram Q15): the Send API answers one id and the webhook's
 * echo, its receipts and the re-read name the message by another, so the echo is attached to our own
 * row instead of landing as a second "From the app" message. The platform is a fake source; nothing leaves.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDisposableDb } from "../helpers/test-db";
import type { ConversationSource, OutgoingMessage } from "@server/channels/conversation-source.types";
import type { FactOf } from "@server/shared/social-events/facts";

const RUN = Date.now();

describe.skipIf(!isDisposableDb)("an echo of our own send is our row, once (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let send: typeof import("@server/inbox/inbox-send.service").inboxSendService;
  let intake: typeof import("@server/inbox/inbox-intake.service").inboxIntake;
  const orgs: string[] = [];
  const users: string[] = [];
  let orgId = "";
  let ig = "";
  let memberId = "";

  /** Runs inside the fake send, before its answer: the echo racing the send job (Meta's webhook can beat it). */
  let duringSend: ((message: OutgoingMessage) => Promise<void>) | null = null;
  const sentIds: string[] = [];
  const fake: ConversationSource = {
    platform: "instagram",
    window: () => ({ state: "open", closesAt: null }),
    async send(message) {
      await duringSend?.(message);
      const id = `bmV3X2lnX2Rt-${randomUUID()}`;
      sentIds.push(id);
      return { platformMessageId: id };
    },
    markRead: async () => undefined,
    typing: async () => undefined,
    fetchMedia: async () => ({ bytes: Buffer.alloc(0), mimeType: null }),
    actions: () => [],
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ inboxSendService: send } = await import("@server/inbox/inbox-send.service"));
    ({ inboxIntake: intake } = await import("@server/inbox/inbox-intake.service"));
    const { registerConversationSource, resetConversationSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerConversationSource(fake);
    const org = await prisma.org.create({
      data: { code: `IGE-${RUN}`, handle: `ige${RUN}`, name: "Instagram echo shop", email: `ige-${RUN}@example.invalid` },
      select: { id: true },
    });
    orgId = org.id;
    orgs.push(org.id);
    ig = (await prisma.channelConnection.create({
      data: { orgId, channel: "instagram", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `IGE-${RUN}` },
      select: { id: true },
    })).id;
    const user = await prisma.user.create({ data: { email: `ige-member-${RUN}@example.invalid`, name: "Farida" }, select: { id: true } });
    users.push(user.id);
    memberId = user.id;
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = ANY($1::text[])`, orgs);
    await prisma.conversation.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.orgDataKey.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.org.deleteMany({ where: { id: { in: orgs } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    const { resetConversationSources, registerBuiltSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerBuiltSources();
  });

  beforeEach(() => {
    duringSend = null;
    sentIds.length = 0;
  });

  const base = (personKey: string, at = new Date()) => ({
    key: `ev-${randomUUID()}`,
    connectionId: ig,
    platform: "instagram" as const,
    occurredAt: at,
    personKey,
    personScopedId: personKey,
    personName: null,
    personHandle: null,
    personPhone: null,
    attachments: [],
    replyTo: null,
    buttonPayload: null,
    storyRef: null,
    productRetailerId: null,
    referral: null,
    unsupportedLabel: null,
    coordinates: null,
  });

  /** A buyer writes: their DM thread, open for a reply. */
  async function buyerWrites(text = "price?") {
    const personKey = `IGSID-${randomUUID()}`;
    await intake.messages([{ ...base(personKey), kind: "inbound-message", messageId: `aWdf-in-${randomUUID()}`, messageKind: "text", text }], true);
    const thread = await prisma.conversation.findFirst({ where: { orgId, threadKey: `dm:${personKey}` }, select: { id: true } });
    if (!thread) throw new Error("the buyer's message made no thread");
    return { personKey, conversationId: thread.id };
  }

  const echo = (personKey: string, text: string, fromOurApp: boolean | null, messageId = `aWdfZAG1-${randomUUID()}`): FactOf<"outbound-echo"> => ({
    ...base(personKey),
    kind: "outbound-echo",
    messageId,
    messageKind: "text",
    text,
    fromOurApp,
  });

  /** A member's reply, past its hold, sent. */
  async function memberReplies(conversationId: string, text: string) {
    const held = await send.send(orgId, memberId, conversationId, { clientId: randomUUID(), text });
    await prisma.message.update({ where: { id: held.id }, data: { sendAfter: new Date(Date.now() - 1000) } });
    await send.deliver(orgId, held.id);
    return held.id;
  }

  const outbound = (conversationId: string) =>
    prisma.message.findMany({
      where: { conversationId, direction: "OUT" },
      orderBy: [{ sentAt: "asc" }, { id: "asc" }],
      select: { id: true, author: true, state: true, platformMessageId: true, echoedAt: true },
    });

  it("our app's echo takes our row's place in the thread: no 'From the app' copy, and its receipt reads our row", async () => {
    const { personKey, conversationId } = await buyerWrites();
    const id = await memberReplies(conversationId, "Size M is in stock");
    const mid = `aWdfZAG1-${randomUUID()}`;
    await intake.messages([echo(personKey, "Size M is in stock", true, mid)], false);
    await intake.messages([echo(personKey, "Size M is in stock", true, mid)], false); // redelivered

    const rows = await outbound(conversationId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id, author: "MEMBER", state: "SENT", platformMessageId: mid });
    expect(rows[0].echoedAt).not.toBeNull();

    await intake.statuses([
      { kind: "message-status", key: `ev-${randomUUID()}`, connectionId: ig, platform: "instagram", occurredAt: new Date(), messageId: mid, status: "read", recipientKey: personKey, callbackRef: null, errorCode: null, pricingCategory: null, billable: null, windowClosesAt: null },
    ]);
    expect((await outbound(conversationId))[0]).toMatchObject({ id, state: "READ" });
  });

  it("an automatic reply is attached the same way", async () => {
    const { personKey, conversationId } = await buyerWrites();
    const sent = await send.sendAutomatic({ orgId, conversationId, key: `auto-${randomUUID()}`, text: "Thanks! We reply within the hour." });
    await send.deliver(orgId, sent.id);
    await intake.messages([echo(personKey, "Thanks! We reply within the hour.", true)], false);
    expect((await outbound(conversationId)).map((r) => r.author)).toEqual(["AUTOMATIC"]);
  });

  it("two identical replies take one echo each, oldest first, and neither lands twice", async () => {
    const { personKey, conversationId } = await buyerWrites();
    const first = await memberReplies(conversationId, "ok");
    const second = await memberReplies(conversationId, "ok");
    await intake.messages([echo(personKey, "ok", true, `aWdf-a-${RUN}`), echo(personKey, "ok", true, `aWdf-b-${RUN}`)], false);
    const rows = await outbound(conversationId);
    expect(rows.map((r) => [r.id, r.author, r.platformMessageId])).toEqual([
      [first, "MEMBER", `aWdf-a-${RUN}`],
      [second, "MEMBER", `aWdf-b-${RUN}`],
    ]);
  });

  it("in a busy thread, an echo still finds its reply behind many still awaiting theirs", async () => {
    const { personKey, conversationId } = await buyerWrites();
    for (let i = 0; i < 11; i++) await memberReplies(conversationId, `earlier ${i}`);
    const target = await memberReplies(conversationId, "Size M is in stock");
    const mid = `aWdf-busy-${randomUUID()}`;
    await intake.messages([echo(personKey, "Size M is in stock", true, mid)], false);
    const rows = await outbound(conversationId);
    expect(rows.filter((r) => r.author === "APP")).toHaveLength(0);
    expect(rows.find((r) => r.id === target)).toMatchObject({ platformMessageId: mid });
  });

  it("an echo that beats the send's answer settles the claimed row, and the answer does not undo it", async () => {
    const { personKey, conversationId } = await buyerWrites();
    const mid = `aWdf-race-${randomUUID()}`;
    duringSend = async (message) => intake.messages([echo(personKey, message.text ?? "", true, mid)], false);
    const id = await memberReplies(conversationId, "Shipping is free");
    const rows = await outbound(conversationId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id, author: "MEMBER", state: "SENT", platformMessageId: mid });
  });

  it("the re-read's echo, which names no app, is attached by its words; a webhook echo after it is already ours", async () => {
    const { personKey, conversationId } = await buyerWrites();
    const id = await memberReplies(conversationId, "Sending the link now");
    const mid = `aWdf-reread-${randomUUID()}`;
    await intake.messages([echo(personKey, "Sending the link now", null, mid)], false);
    await intake.messages([echo(personKey, "Sending the link now", true, mid)], false);
    expect((await outbound(conversationId)).map((r) => [r.id, r.platformMessageId])).toEqual([[id, mid]]);
  });

  it("what the shop wrote in Instagram's app, or another app sent, stays 'From the app'", async () => {
    const { personKey, conversationId } = await buyerWrites();
    await memberReplies(conversationId, "See you soon");
    // Same words from another app: not ours, whatever it says.
    await intake.messages([echo(personKey, "See you soon", false)], false);
    // Different words with no app named: nothing of ours to attach to.
    await intake.messages([echo(personKey, "Typed in the app", null)], false);
    expect((await outbound(conversationId)).map((r) => r.author)).toEqual(["MEMBER", "APP", "APP"]);
  });

  it("an echo is never attached to a reply that has not left, nor to one long before it", async () => {
    const { personKey, conversationId } = await buyerWrites();
    const held = await send.send(orgId, memberId, conversationId, { clientId: randomUUID(), text: "held one" });
    const old = await memberReplies(conversationId, "old one");
    await prisma.message.update({ where: { id: old }, data: { sentAt: new Date(Date.now() - 60 * 60_000) } });
    await intake.messages([echo(personKey, "held one", true), echo(personKey, "old one", true)], false);
    const rows = await outbound(conversationId);
    expect(rows.find((r) => r.id === held.id)).toMatchObject({ state: "HELD", echoedAt: null });
    expect(rows.find((r) => r.id === old)).toMatchObject({ echoedAt: null });
    expect(rows.filter((r) => r.author === "APP")).toHaveLength(2);
  });
});
