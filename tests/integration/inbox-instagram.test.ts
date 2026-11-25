/**
 * Instagram's recorded webhook payloads end to end (social-selling inbox-instagram unit 1): signed
 * delivery → stored event → drain → translator → the inbox's sinks → conversations and messages.
 */
import "dotenv/config";
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isDisposableDb } from "../helpers/test-db";

const SECRET = "integration-inbox-instagram-secret";
const RUN = Date.now();
const ACCOUNT = `IGI-${RUN}`;
const BUYER = `IGSID-${RUN}`;
const COMMENTER = `IGU-${RUN}`;
const T0 = 1764064800; // seconds; every event below is a minute after the last

describe.skipIf(!isDisposableDb)("Instagram messages and comments land in the inbox (local db)", () => {
  const OTHER_ACCOUNT = `IGI2-${RUN}`;
  const previousSecret = process.env.META_INSTAGRAM_APP_SECRET;
  let orgId = "";
  let connectionId = "";
  let otherOrgId = "";
  let otherConnectionId = "";

  async function newShop(tag: string, account: string) {
    const { prisma } = await import("@server/shared/prisma");
    const org = await prisma.org.create({
      data: { code: `${tag}-${RUN}`, handle: `${tag}${RUN}`.toLowerCase(), name: "Instagram inbox shop", email: `${tag}-${RUN}@example.invalid` },
      select: { id: true },
    });
    const connection = await prisma.channelConnection.create({
      data: { orgId: org.id, channel: "instagram", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: account },
      select: { id: true },
    });
    return { orgId: org.id, connectionId: connection.id };
  }

  beforeAll(async () => {
    process.env.META_INSTAGRAM_APP_SECRET = SECRET;
    ({ orgId, connectionId } = await newShop("IGI", ACCOUNT));
    ({ orgId: otherOrgId, connectionId: otherConnectionId } = await newShop("IGJ", OTHER_ACCOUNT));
    await import("@server/inbox/inbox.sinks");
  });

  afterAll(async () => {
    if (previousSecret === undefined) delete process.env.META_INSTAGRAM_APP_SECRET;
    else process.env.META_INSTAGRAM_APP_SECRET = previousSecret;
    const { prisma } = await import("@server/shared/prisma");
    const orgs = [orgId, otherOrgId];
    await prisma.metaEvent.deleteMany({ where: { connectionId: { in: [connectionId, otherConnectionId] } } });
    await prisma.conversation.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.orgDataKey.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.org.deleteMany({ where: { id: { in: orgs } } });
  });

  /** One delivery as Meta posts it, signed with the Instagram app's secret, then drained. */
  async function deliver(entry: { messaging?: unknown[]; changes?: unknown[] }, account = ACCOUNT, connection = connectionId) {
    const { metaIntakeService } = await import("@server/channels/meta-intake.service");
    const { metaDrainService } = await import("@server/channels/meta-drain.service");
    const raw = Buffer.from(JSON.stringify({ object: "instagram", entry: [{ id: account, time: T0, messaging: [], changes: [], ...entry }] }));
    const outcome = await metaIntakeService.receive("instagram", raw, `sha256=${createHmac("sha256", SECRET).update(raw).digest("hex")}`);
    expect(outcome.kind).toBe("accepted");
    const drained = await metaDrainService.drain(connection);
    expect(drained).toMatchObject({ claimed: true, dead: 0 });
  }

  const dm = (minute: number, message: Record<string, unknown>, from = BUYER, to = ACCOUNT) => ({
    sender: { id: from },
    recipient: { id: to },
    timestamp: (T0 + minute * 60) * 1000,
    message,
  });

  async function thread(threadKey: string) {
    const { prisma } = await import("@server/shared/prisma");
    const conversation = await prisma.conversation.findUnique({
      where: { orgId_platform_threadKey: { orgId, platform: "instagram", threadKey } },
    });
    if (!conversation) throw new Error(`No conversation ${threadKey}`);
    const messages = await prisma.message.findMany({ where: { conversationId: conversation.id }, orderBy: [{ sentAt: "asc" }, { id: "asc" }] });
    return { conversation, messages };
  }

  const open = async (row: { id: string; bodySealed: string | null }) => {
    const { seal } = await import("@server/shared/seal/seal");
    return row.bodySealed ? seal.open({ orgId, table: "Message", rowId: row.id }, row.bodySealed) : null;
  };

  it("a DM, a story reply with its story, a mention, a reaction, an edit and an app echo land in one DM thread, once (spec A1)", async () => {
    const delivery = {
      messaging: [
        dm(1, { mid: `m1-${RUN}`, text: "price?" }),
        dm(2, { mid: `m2-${RUN}`, text: "this one?", reply_to: { story: { id: `S-${RUN}`, url: "https://cdn.example/story.jpg" } } }),
        dm(3, { mid: `m3-${RUN}`, attachments: [{ type: "story_mention", payload: { url: "https://cdn.example/mention.jpg" } }] }),
        { sender: { id: BUYER }, recipient: { id: ACCOUNT }, timestamp: (T0 + 4 * 60) * 1000, reaction: { mid: `m1-${RUN}`, action: "react", reaction: "love", emoji: "❤️" } },
        { sender: { id: BUYER }, recipient: { id: ACCOUNT }, timestamp: (T0 + 5 * 60) * 1000, message_edit: { mid: `m1-${RUN}`, text: "price please?", num_edit: 1 } },
        dm(6, { mid: `m6-${RUN}`, text: "₹1,200", is_echo: true }, ACCOUNT, BUYER),
      ],
    };
    await deliver(delivery);
    await deliver(delivery); // Meta redelivers: nothing new is stored

    const { conversation, messages } = await thread(`dm:${BUYER}`);
    // The shop answered last, from the app: the thread is no longer waiting on anyone here.
    expect(conversation).toMatchObject({ kind: "DM", personKey: BUYER, lastMessageKind: "TEXT" });
    expect(messages.map((m) => [m.kind, m.direction, m.author, m.label, m.attachmentRef, m.refersTo])).toEqual([
      ["TEXT", "IN", "PERSON", null, null, null],
      ["TEXT", "IN", "PERSON", "Replied to your story", "https://cdn.example/story.jpg", null],
      ["UNSUPPORTED", "IN", "PERSON", "A mention in their story", "https://cdn.example/mention.jpg", null],
      ["REACTION", "IN", "PERSON", null, null, `m1-${RUN}`],
      ["EDIT", "IN", "PERSON", null, null, `m1-${RUN}`],
      ["TEXT", "OUT", "APP", null, null, null],
    ]);
    expect(await Promise.all(messages.map(open))).toEqual(["price?", "this one?", null, "❤️", "price please?", "₹1,200"]);
  });

  it("a comment and a reply under it are one thread under the post; the shop's reply from the app is outbound (spec A1)", async () => {
    const media = { id: `MEDIA-${RUN}`, media_product_type: "FEED" };
    const top = `C1-${RUN}`;
    await deliver({ changes: [{ field: "comments", value: { id: top, text: "price?", from: { id: COMMENTER, username: "zara" }, media, timestamp: T0 + 600 } }] });
    await deliver({
      changes: [
        { field: "comments", value: { id: `C2-${RUN}`, parent_id: top, text: "DM me", from: { id: ACCOUNT, username: "shop" }, media, timestamp: T0 + 660 } },
        { field: "comments", value: { id: `C3-${RUN}`, parent_id: top, text: "ok", from: { id: COMMENTER, username: "zara" }, media, timestamp: T0 + 720 } },
      ],
    });

    const { conversation, messages } = await thread(`comment:${top}`);
    expect(conversation).toMatchObject({ kind: "COMMENT", postRef: media.id, personKey: COMMENTER, personHandle: "zara" });
    expect(messages.map((m) => [m.direction, m.author, m.platformMessageId])).toEqual([
      ["IN", "PERSON", top],
      ["OUT", "APP", `C2-${RUN}`],
      ["IN", "PERSON", `C3-${RUN}`],
    ]);
  });

  it("a seen event marks the shop's message read, and never another shop's row with the same id (spec A1)", async () => {
    const mid = `m7-${RUN}`;
    await deliver({ messaging: [dm(7, { mid, text: "in stock", is_echo: true }, ACCOUNT, BUYER)] });
    await deliver({ messaging: [dm(7, { mid, text: "in stock", is_echo: true }, OTHER_ACCOUNT, BUYER)] }, OTHER_ACCOUNT, otherConnectionId);
    await deliver({ messaging: [{ sender: { id: BUYER }, recipient: { id: ACCOUNT }, timestamp: (T0 + 8 * 60) * 1000, read: { mid } }] });

    const { prisma } = await import("@server/shared/prisma");
    expect(await prisma.message.findFirst({ where: { orgId, platformMessageId: mid } })).toMatchObject({ state: "READ" });
    expect(await prisma.message.findFirst({ where: { orgId: otherOrgId, platformMessageId: mid } })).toMatchObject({ state: "SENT" });
  });
});
