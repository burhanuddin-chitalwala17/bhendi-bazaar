/**
 * The person's name and handle on an Instagram DM thread (inbox-core Q15, inbox-instagram Q16): a DM carries
 * only the person's id, so a thread with neither is named once by a job asking the platform's profile,
 * never on the message's own path. The platform is a fake source; nothing leaves.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDisposableDb } from "../helpers/test-db";
import type { ConversationSource } from "@server/channels/conversation-source.types";

const RUN = Date.now();

describe.skipIf(!isDisposableDb)("an Instagram DM thread is named from the person's profile (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let intake: typeof import("@server/inbox/inbox-intake.service").inboxIntake;
  let naming: typeof import("@server/inbox/inbox-naming.service").inboxNaming;
  const orgs: string[] = [];
  let orgId = "";
  let ig = "";

  let answer: { name: string | null; handle: string | null } | "refused" | "down" = { name: "Ayesha Khan", handle: "ayesha.k" };
  const asked: string[] = [];
  const fake: ConversationSource = {
    platform: "instagram",
    window: () => ({ state: "open", closesAt: null }),
    send: async () => ({ platformMessageId: "unused" }),
    markRead: async () => undefined,
    typing: async () => undefined,
    fetchMedia: async () => ({ bytes: Buffer.alloc(0), mimeType: null }),
    actions: () => [],
    async personProfile(_connectionId, personKey) {
      asked.push(personKey);
      const { MetaError } = await import("@server/channels/providers/meta/errors");
      if (answer === "refused") throw new MetaError("permission", "test.profile");
      if (answer === "down") throw new MetaError("unavailable", "test.profile");
      return answer;
    },
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ inboxIntake: intake } = await import("@server/inbox/inbox-intake.service"));
    ({ inboxNaming: naming } = await import("@server/inbox/inbox-naming.service"));
    const { registerConversationSource, resetConversationSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerConversationSource(fake);
    orgId = (await prisma.org.create({
      data: { code: `IGN-${RUN}`, handle: `ign${RUN}`, name: "Instagram names shop", email: `ign-${RUN}@example.invalid` },
      select: { id: true },
    })).id;
    orgs.push(orgId);
    ig = (await prisma.channelConnection.create({
      data: { orgId, channel: "instagram", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `IGN-${RUN}` },
      select: { id: true },
    })).id;
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = ANY($1::text[])`, orgs);
    await prisma.conversation.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.orgDataKey.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.org.deleteMany({ where: { id: { in: orgs } } });
    const { resetConversationSources, registerBuiltSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerBuiltSources();
  });

  beforeEach(() => {
    answer = { name: "Ayesha Khan", handle: "ayesha.k" };
    asked.length = 0;
  });

  async function buyerWrites(personKey: string, text = "price?") {
    await intake.messages(
      [
        {
          kind: "inbound-message",
          key: `ev-${randomUUID()}`,
          connectionId: ig,
          platform: "instagram",
          occurredAt: new Date(),
          personKey,
          personScopedId: personKey,
          personName: null,
          personHandle: null,
          personPhone: null,
          messageId: `aWdf-${randomUUID()}`,
          messageKind: "text",
          text,
          attachments: [],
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
    const thread = await prisma.conversation.findFirst({ where: { orgId, threadKey: `dm:${personKey}` }, select: { id: true, personName: true, personHandle: true } });
    if (!thread) throw new Error("the buyer's message made no thread");
    return thread;
  }

  const namingJobs = (conversationId: string) =>
    prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id::text FROM pgboss.job WHERE data->>'type' = 'inbox.name-person' AND data->'payload'->>'conversationId' = $1`,
      conversationId,
    );

  it("a DM with no name queues one lookup however many messages follow, and the job names the thread", async () => {
    const personKey = `IGSID-${randomUUID()}`;
    const thread = await buyerWrites(personKey);
    expect(thread).toMatchObject({ personName: null, personHandle: null });
    await buyerWrites(personKey, "hello?");
    expect(await namingJobs(thread.id)).toHaveLength(1);
    expect(asked).toEqual([]); // nothing asked on the message's own path

    expect(await naming.name(orgId, thread.id)).toBe("named");
    expect(asked).toEqual([personKey]);
    expect(await prisma.conversation.findUnique({ where: { id: thread.id }, select: { personName: true, personHandle: true } })).toEqual({
      personName: "Ayesha Khan",
      personHandle: "ayesha.k",
    });

    // Named now: a later message asks nothing, and a job run again changes nothing.
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'conversationId' = $1`, thread.id);
    await buyerWrites(personKey, "still there?");
    expect(await namingJobs(thread.id)).toHaveLength(0);
    expect(await naming.name(orgId, thread.id)).toBe("already");
    expect(asked).toEqual([personKey]);
  });

  it("a profile the platform will not give leaves the thread as it was; one it could not give now is retried by the queue", async () => {
    const refused = await buyerWrites(`IGSID-${randomUUID()}`);
    answer = "refused";
    expect(await naming.name(orgId, refused.id)).toBe("none");
    expect(await prisma.conversation.findUnique({ where: { id: refused.id }, select: { personName: true } })).toEqual({ personName: null });

    const later = await buyerWrites(`IGSID-${randomUUID()}`);
    answer = "down";
    const { ProfileLaterError } = await import("@server/inbox/inbox-naming.service");
    await expect(naming.name(orgId, later.id)).rejects.toThrow(ProfileLaterError);
  });

  it("a handle alone still names the thread, and another shop's thread is never looked up", async () => {
    const thread = await buyerWrites(`IGSID-${randomUUID()}`);
    answer = { name: null, handle: "zara_bb" };
    expect(await naming.name(orgId, thread.id)).toBe("named");
    expect(await prisma.conversation.findUnique({ where: { id: thread.id }, select: { personName: true, personHandle: true } })).toEqual({ personName: null, personHandle: "zara_bb" });
    asked.length = 0;
    expect(await naming.name("another-shop", thread.id)).toBe("already");
    expect(asked).toEqual([]);
  });

  it("a thread from before naming, whose person never wrote again, is queued by the backfill once, however often it runs", async () => {
    const thread = await buyerWrites(`IGSID-${randomUUID()}`);
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'conversationId' = $1`, thread.id);
    expect(await namingJobs(thread.id)).toHaveLength(0);
    expect(await naming.queueUnnamed(["instagram"])).toBeGreaterThanOrEqual(1);
    await naming.queueUnnamed(["instagram"]);
    expect(await namingJobs(thread.id)).toHaveLength(1);
  });
});
