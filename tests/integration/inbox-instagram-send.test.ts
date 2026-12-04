/**
 * Instagram's sends against a real database (social-selling inbox-instagram unit 2): a comment answered
 * by one DM, refused the second time before anything is called, and a comment hidden and unhidden. The
 * platform is a fake Instagram source; nothing leaves.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDisposableDb } from "../helpers/test-db";
import type { ConversationSource, OutgoingMessage } from "@server/channels/conversation-source.types";

const RUN = Date.now();
const DAY = 86_400_000;

describe.skipIf(!isDisposableDb)("Instagram private replies and hiding (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let send: typeof import("@server/inbox/inbox-send.service").inboxSendService;
  let actions: typeof import("@server/inbox/inbox-actions.service").inboxActions;
  let read: typeof import("@server/inbox/inbox-read.service").inboxRead;
  const orgs: string[] = [];
  const users: string[] = [];
  let orgId = "";
  let ig = "";
  let otherOrgId = "";
  let memberId = "";

  const sends: OutgoingMessage[] = [];
  const hides: Array<{ commentId: string; hidden: boolean }> = [];
  let hideFails = false;
  const fake: ConversationSource = {
    platform: "instagram",
    window: ({ kind }) => ({ state: kind === "COMMENT" ? "open" : "shut", closesAt: null }),
    async send(message) {
      sends.push(message);
      return { platformMessageId: `mid.out-${randomUUID()}` };
    },
    markRead: async () => undefined,
    typing: async () => undefined,
    fetchMedia: async () => ({ bytes: Buffer.alloc(0), mimeType: null }),
    actions: (kind) => (kind === "COMMENT" ? ["hide_comment", "unhide_comment", "private_reply"] : []),
    async setCommentHidden(_connectionId, commentId, hidden) {
      if (hideFails) {
        const { MetaError } = await import("@server/channels/providers/meta/errors");
        throw new MetaError("unavailable", "test.hide");
      }
      hides.push({ commentId, hidden });
    },
    privateReplyClosesAt: (at) => new Date(at.getTime() + 7 * DAY),
  };

  async function newShop(tag: string) {
    const org = await prisma.org.create({
      data: { code: `IGS-${tag}-${RUN}`, handle: `igs${tag}${RUN}`.toLowerCase(), name: "Instagram send shop", email: `igs-${tag}-${RUN}@example.invalid` },
      select: { id: true },
    });
    orgs.push(org.id);
    const connection = await prisma.channelConnection.create({
      data: { orgId: org.id, channel: "instagram", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `IGS-${tag}-${RUN}` },
      select: { id: true },
    });
    return { orgId: org.id, ig: connection.id };
  }

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ inboxSendService: send } = await import("@server/inbox/inbox-send.service"));
    ({ inboxActions: actions } = await import("@server/inbox/inbox-actions.service"));
    ({ inboxRead: read } = await import("@server/inbox/inbox-read.service"));
    const { registerConversationSource, resetConversationSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerConversationSource(fake);
    ({ orgId, ig } = await newShop("a"));
    ({ orgId: otherOrgId } = await newShop("b"));
    const user = await prisma.user.create({ data: { email: `igs-member-${RUN}@example.invalid`, name: "Farida" }, select: { id: true } });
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
    sends.length = 0;
    hides.length = 0;
    hideFails = false;
  });

  /** A buyer comments under a post, `daysAgo` days back. */
  async function comment(daysAgo = 0) {
    const { inboxIntake } = await import("@server/inbox/inbox-intake.service");
    const personKey = `IGU-${randomUUID()}`;
    const commentId = `c-${randomUUID()}`;
    await inboxIntake.comments([
      {
        kind: "comment",
        key: `ev-${randomUUID()}`,
        connectionId: ig,
        platform: "instagram",
        occurredAt: new Date(Date.now() - daysAgo * DAY),
        personKey,
        personScopedId: personKey,
        personName: null,
        personHandle: "ayesha",
        personPhone: null,
        commentId,
        parentId: null,
        mediaId: "media-1",
        text: "Price?",
      },
    ]);
    const thread = await prisma.conversation.findFirst({ where: { orgId, threadKey: `comment:${commentId}` }, select: { id: true } });
    const message = await prisma.message.findFirst({ where: { orgId, platformMessageId: commentId }, select: { id: true } });
    return { conversationId: thread!.id, messageId: message!.id, commentId, personKey };
  }

  const dm = (text = "It's ₹1,200 — shall I send the link?") => ({ clientId: randomUUID(), text });

  it("a comment answered privately becomes a DM conversation, and the DM goes to the comment (spec A4)", async () => {
    const c = await comment();
    const answer = await send.privateReply(orgId, memberId, c.conversationId, dm());
    const thread = await prisma.conversation.findUnique({ where: { id: answer.conversationId } });
    expect(thread).toMatchObject({ kind: "DM", threadKey: `dm:${c.personKey}`, personHandle: "ayesha" });
    const commentThread = await prisma.conversation.findUnique({ where: { id: c.conversationId } });
    expect(commentThread?.privateReplyConversationId).toBe(answer.conversationId);
    expect(commentThread?.privateReplySentAt).not.toBeNull();

    // Not held: the job sends at once, past the new DM's shut window, addressed to the comment.
    await send.deliver(orgId, answer.message.id);
    expect(sends).toHaveLength(1);
    expect(sends[0]).toMatchObject({ privateReplyTo: c.commentId, conversation: { kind: "DM", personKey: c.personKey } });
    expect((await prisma.message.findUnique({ where: { id: answer.message.id } }))?.state).toBe("SENT");

    const view = await read.thread(orgId, c.conversationId);
    expect(view.conversation.actions).toEqual(["hide_comment", "unhide_comment", "private_reply"]);
    expect(view.conversation.privateReply).toMatchObject({ conversationId: answer.conversationId });
    expect(view.conversation.privateReply?.closesAt).not.toBeNull();
  });

  it("a second private reply to the same comment is refused with the reason, nothing queued (spec A4)", async () => {
    const c = await comment();
    await send.privateReply(orgId, memberId, c.conversationId, dm());
    await expect(send.privateReply(orgId, memberId, c.conversationId, dm("again"))).rejects.toThrow("You've already sent a DM for this comment.");
    expect(await prisma.message.count({ where: { orgId, refersTo: c.commentId } })).toBe(1);
  });

  it("two racing private replies to one comment: one is written, the other refused (spec A4)", async () => {
    const c = await comment();
    const results = await Promise.allSettled([
      send.privateReply(orgId, memberId, c.conversationId, dm("one")),
      send.privateReply(orgId, memberId, c.conversationId, dm("two")),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.message.count({ where: { orgId, refersTo: c.commentId } })).toBe(1);
  });

  it("a double tap with one client id is one private reply", async () => {
    const c = await comment();
    const body = dm();
    const first = await send.privateReply(orgId, memberId, c.conversationId, body);
    await expect(send.privateReply(orgId, memberId, c.conversationId, body)).resolves.toEqual(first);
  });

  it("one client id reused on another comment answers neither with the other's reply, and claims nothing", async () => {
    const a = await comment();
    const b = await comment();
    const body = dm();
    await send.privateReply(orgId, memberId, a.conversationId, body);
    await expect(send.privateReply(orgId, memberId, b.conversationId, body)).rejects.toThrow("You've already sent a DM for this comment.");
    expect((await prisma.conversation.findUnique({ where: { id: b.conversationId } }))?.privateReplySentAt).toBeNull();
  });

  it("a reply that arrived before its top comment: no private reply until the top lands, then the DM is the commenter's", async () => {
    const { inboxIntake } = await import("@server/inbox/inbox-intake.service");
    const top = `c-${randomUUID()}`;
    const starter = `IGU-${randomUUID()}`;
    const replier = `IGU-${randomUUID()}`;
    const fact = (commentId: string, personKey: string, parentId: string | null, handle: string) => ({
      kind: "comment" as const, key: `ev-${randomUUID()}`, connectionId: ig, platform: "instagram" as const, occurredAt: new Date(),
      personKey, personScopedId: personKey, personName: null, personHandle: handle, personPhone: null,
      commentId, parentId, mediaId: "media-1", text: "Price?",
    });
    await inboxIntake.comments([fact(`c-${randomUUID()}`, replier, top, "zara")]);
    const thread = await prisma.conversation.findFirst({ where: { orgId, threadKey: `comment:${top}` }, select: { id: true } });
    await expect(send.privateReply(orgId, memberId, thread!.id, dm())).rejects.toThrow("This comment hasn't reached your inbox yet.");

    await inboxIntake.comments([fact(top, starter, null, "ayesha")]);
    expect(await prisma.conversation.findUnique({ where: { id: thread!.id } })).toMatchObject({ personKey: starter, personHandle: "ayesha" });
    const answer = await send.privateReply(orgId, memberId, thread!.id, dm());
    expect((await prisma.conversation.findUnique({ where: { id: answer.conversationId } }))?.threadKey).toBe(`dm:${starter}`);
  });

  it("private replies close seven days after the comment", async () => {
    const c = await comment(8);
    await expect(send.privateReply(orgId, memberId, c.conversationId, dm())).rejects.toThrow("Private replies close 7 days after a comment.");
    expect(await prisma.conversation.count({ where: { orgId, threadKey: `dm:${c.personKey}` } })).toBe(0);
  });

  it("a DM thread cannot be answered privately", async () => {
    const c = await comment();
    const { conversationId } = await send.privateReply(orgId, memberId, c.conversationId, dm());
    await expect(send.privateReply(orgId, memberId, conversationId, dm())).rejects.toThrow("Only a comment can be answered by DM.");
  });

  it("a public comment reply takes words only: a picture is refused before anything is queued (inbox-core Q28)", async () => {
    const c = await comment();
    const before = await prisma.message.count({ where: { orgId, conversationId: c.conversationId } });
    await expect(send.send(orgId, memberId, c.conversationId, { clientId: randomUUID(), text: "Here", mediaId: "any-asset" })).rejects.toMatchObject({
      status: 400,
      field: "mediaId",
      message: "A reply to a comment can't carry a picture.",
    });
    expect(await prisma.message.count({ where: { orgId, conversationId: c.conversationId } })).toBe(before);
  });

  it("another shop cannot answer the comment", async () => {
    const c = await comment();
    await expect(send.privateReply(otherOrgId, memberId, c.conversationId, dm())).rejects.toThrow("This conversation isn't in your inbox.");
  });

  it("hides a comment on Instagram and the thread shows it hidden, then Unhide (spec A5)", async () => {
    const c = await comment();
    await expect(actions.setCommentHidden(orgId, c.conversationId, c.messageId, true)).resolves.toEqual({ id: c.messageId, hidden: true });
    expect(hides).toEqual([{ commentId: c.commentId, hidden: true }]);
    let view = await read.thread(orgId, c.conversationId);
    expect(view.messages.find((m) => m.id === c.messageId)?.hidden).toBe(true);

    await actions.setCommentHidden(orgId, c.conversationId, c.messageId, false);
    view = await read.thread(orgId, c.conversationId);
    expect(view.messages.find((m) => m.id === c.messageId)?.hidden).toBe(false);
  });

  it("a hide Instagram did not do leaves the comment shown (spec A5)", async () => {
    const c = await comment();
    hideFails = true;
    await expect(actions.setCommentHidden(orgId, c.conversationId, c.messageId, true)).rejects.toThrow("Instagram didn't change it. Try again.");
    expect((await prisma.message.findUnique({ where: { id: c.messageId } }))?.hidden).toBe(false);
  });

  it("another shop cannot hide the comment, and nothing is called", async () => {
    const c = await comment();
    await expect(actions.setCommentHidden(otherOrgId, c.conversationId, c.messageId, true)).rejects.toThrow("This comment isn't in your inbox.");
    expect(hides).toHaveLength(0);
  });

  it("the shop's own reply is not hidden from here", async () => {
    const c = await comment();
    const { inboxIntake } = await import("@server/inbox/inbox-intake.service");
    const { socialOwners } = await import("@server/channels/social-owners.service");
    const self = (await socialOwners.of([ig])).get(ig)!.selfIds[0];
    const replyId = `c-${randomUUID()}`;
    await inboxIntake.comments([
      {
        kind: "comment", key: `ev-${randomUUID()}`, connectionId: ig, platform: "instagram", occurredAt: new Date(),
        personKey: self, personScopedId: self, personName: null, personHandle: null, personPhone: null,
        commentId: replyId, parentId: c.commentId, mediaId: "media-1", text: "DM sent!",
      },
    ]);
    const ours = await prisma.message.findFirst({ where: { orgId, platformMessageId: replyId }, select: { id: true } });
    await expect(actions.setCommentHidden(orgId, c.conversationId, ours!.id, true)).rejects.toThrow("This comment isn't in your inbox.");
    expect(hides).toHaveLength(0);
  });
});
