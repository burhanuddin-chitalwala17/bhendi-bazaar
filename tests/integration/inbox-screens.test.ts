/**
 * What the inbox's screens read beyond unit 2 (social-selling inbox-core unit 5): the tabs a shop
 * has (R1), the reply box's state asked of the source (R6, A3), a voice note's file fetched through
 * the platform for the shop's own members only (R8, A4), and who replied by first name (R3, A2).
 * The platform is a fake source; nothing leaves.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDisposableDb } from "../helpers/test-db";
import type { ConversationSource, ReplyWindow } from "@server/channels/conversation-source.types";

const RUN = Date.now();
const HOUR = 3_600_000;

describe.skipIf(!isDisposableDb)("inbox screens (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let read: typeof import("@server/inbox/inbox-read.service").inboxRead;
  const orgs: string[] = [];
  const users: string[] = [];
  let orgId = "";
  let wa = "";
  let otherOrgId = "";

  let window: (lastInboundAt: Date | null, now: Date) => ReplyWindow = () => ({ state: "open", closesAt: null });
  const fetched: string[] = [];
  const fake: ConversationSource = {
    platform: "whatsapp",
    window: ({ lastInboundAt, now }) => window(lastInboundAt, now),
    send: async () => ({ platformMessageId: "unused" }),
    markRead: async () => undefined,
    typing: async () => undefined,
    async fetchMedia(_connectionId, ref) {
      fetched.push(ref);
      return { bytes: Buffer.from("OggS-voice"), mimeType: "audio/ogg" };
    },
    actions: () => [],
  };

  async function newShop(tag: string, channel: "whatsapp" | "instagram" | null = "whatsapp") {
    const org = await prisma.org.create({
      data: { code: `SCR-${tag}-${RUN}`, handle: `scr${tag}${RUN}`.toLowerCase(), name: "Screens shop", email: `scr-${tag}-${RUN}@example.invalid` },
      select: { id: true },
    });
    orgs.push(org.id);
    if (!channel) return { orgId: org.id, connectionId: "" };
    const connection = await prisma.channelConnection.create({
      data: { orgId: org.id, channel, state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `SCR-${tag}-${RUN}` },
      select: { id: true },
    });
    return { orgId: org.id, connectionId: connection.id };
  }

  /** A buyer writes in, with a voice note when asked. */
  async function thread(connectionId: string, opts: { voice?: boolean; at?: Date } = {}): Promise<{ conversationId: string; messageId: string }> {
    const { inboxIntake } = await import("@server/inbox/inbox-intake.service");
    const personKey = `p-${randomUUID()}`;
    await inboxIntake.messages(
      [
        {
          kind: "inbound-message",
          key: `ev-${randomUUID()}`,
          connectionId,
          platform: "whatsapp",
          occurredAt: opts.at ?? new Date(),
          personKey,
          personScopedId: null,
          personName: "Ayesha",
          personHandle: null,
          personPhone: "+919800000001",
          messageId: `wamid-${randomUUID()}`,
          messageKind: opts.voice ? "audio" : "text",
          text: opts.voice ? null : "Is the blue kurta in size M?",
          attachments: opts.voice ? [{ ref: `media-${randomUUID()}`, mimeType: "audio/ogg", caption: null, fileName: null }] : [],
          replyTo: null,
          buttonPayload: null,
          storyRef: null,
          productRetailerId: null,
          referral: null,
          unsupportedLabel: null,
          coordinates: null,
        },
      ],
      true,
    );
    const c = await prisma.conversation.findFirst({ where: { connectionId, personKey }, select: { id: true } });
    expect(c).not.toBeNull();
    const m = await prisma.message.findFirst({ where: { conversationId: c!.id }, select: { id: true } });
    expect(m).not.toBeNull();
    return { conversationId: c!.id, messageId: m!.id };
  }

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ inboxRead: read } = await import("@server/inbox/inbox-read.service"));
    const { registerConversationSource, resetConversationSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerConversationSource(fake);
    ({ orgId, connectionId: wa } = await newShop("a"));
    ({ orgId: otherOrgId } = await newShop("b", null));
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = ANY($1::text[])`, orgs);
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.orgDataKey.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.orgMember.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.org.deleteMany({ where: { id: { in: orgs } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    const { resetConversationSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
  });

  beforeEach(async () => {
    window = () => ({ state: "open", closesAt: null });
    fetched.length = 0;
    await prisma.channelConnection.update({ where: { id: wa }, data: { state: "CONNECTED" } });
  });

  it("a tab per connected platform, none for a shop with nothing connected (R1)", async () => {
    expect(await read.tabs(orgId)).toEqual([{ platform: "whatsapp", connected: true, handle: null }]);
    expect(await read.tabs(otherOrgId)).toEqual([]);
  });

  it("a tab names the account people write to, so the first-use line says @handle (inbox-core Q28)", async () => {
    const ig = await prisma.channelConnection.create({
      data: { orgId: otherOrgId, channel: "instagram", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `IG-H-${RUN}`, externalUsername: "niqab.boutique" },
      select: { id: true },
    });
    try {
      expect(await read.tabs(otherOrgId)).toEqual([{ platform: "instagram", connected: true, handle: "niqab.boutique" }]);
    } finally {
      await prisma.channelConnection.delete({ where: { id: ig.id } });
    }
  });

  it("the reply box says what the source allows: free, a person for days, a template since free replies ended (spec A3)", async () => {
    const lastIn = new Date(Date.now() - 26 * HOUR);
    const { conversationId } = await thread(wa, { at: lastIn });

    expect((await read.thread(orgId, conversationId)).conversation.reply).toEqual({ state: "open", closesAt: null, freeEndedAt: null });

    const humanEnds = new Date(Date.now() + 4 * 24 * HOUR);
    window = () => ({ state: "human_agent", closesAt: humanEnds });
    expect((await read.thread(orgId, conversationId)).conversation.reply).toMatchObject({ state: "human_agent", closesAt: humanEnds.toISOString() });

    // The window as it stood at the buyer's last message is where free replies ended.
    const stored = (await prisma.conversation.findUnique({ where: { id: conversationId }, select: { lastInboundAt: true } }))!.lastInboundAt!;
    window = (last, now) =>
      now.getTime() === stored.getTime() ? { state: "open", closesAt: new Date((last ?? now).getTime() + 24 * HOUR) } : { state: "template_only", closesAt: null };
    const reply = (await read.thread(orgId, conversationId)).conversation.reply;
    expect(reply.state).toBe("template_only");
    expect(reply.freeEndedAt).toBe(new Date(stored.getTime() + 24 * HOUR).toISOString());
  });

  it("a disconnected account says Reconnect; a platform with no source says not ready (R6)", async () => {
    const { conversationId } = await thread(wa);
    await prisma.channelConnection.update({ where: { id: wa }, data: { state: "NEEDS_RECONNECT" } });
    expect((await read.thread(orgId, conversationId)).conversation.reply.state).toBe("disconnected");
    expect(await read.tabs(orgId)).toEqual([{ platform: "whatsapp", connected: false, handle: null }]);

    await prisma.channelConnection.update({ where: { id: wa }, data: { state: "CONNECTED" } });
    const { resetConversationSources, registerConversationSource } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    try {
      expect((await read.thread(orgId, conversationId)).conversation.reply.state).toBe("not_ready");
    } finally {
      registerConversationSource(fake);
    }
  });

  it("a voice note's file comes through the platform, for the shop only and while connected (spec A4)", async () => {
    const { messageId } = await thread(wa, { voice: true });
    const media = await read.media(orgId, messageId);
    expect(media && "bytes" in media ? media.mimeType : null).toBe("audio/ogg");
    expect(media && "bytes" in media ? media.bytes.toString() : null).toBe("OggS-voice");
    expect(fetched).toHaveLength(1);

    expect(await read.media(otherOrgId, messageId)).toBeNull();
    await prisma.channelConnection.update({ where: { id: wa }, data: { state: "NEEDS_RECONNECT" } });
    expect(await read.media(orgId, messageId)).toBeNull();
    expect(fetched).toHaveLength(1);
  });

  it("a reply shows its sender's first name to the other members (spec A2)", async () => {
    const user = await prisma.user.create({ data: { email: `scr-member-${RUN}@example.invalid`, name: "Farida Merchant" }, select: { id: true } });
    users.push(user.id);
    await prisma.orgMember.create({ data: { orgId, userId: user.id, role: "OWNER" } });
    const { adminOrgService } = await import("@server/catalog/org.service");
    expect(await adminOrgService.memberFirstNames(orgId)).toEqual({ [user.id]: "Farida" });
  });
});
