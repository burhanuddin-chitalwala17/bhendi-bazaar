/**
 * Instagram's conversations re-read against a real database (social-selling inbox-instagram unit 3):
 * a message Meta's webhook missed lands once, beside the one it did deliver, however often it is read
 * again; and Meta refusing for message access puts the tab's note up until a message proves it back.
 * Instagram is a fake `conversations` read; nothing leaves.
 */
import "dotenv/config";
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isDisposableDb } from "../helpers/test-db";
import type { InstagramMessaging, ReadConversation } from "@server/channels/providers/meta/instagram-messaging";

const SECRET = "integration-inbox-instagram-reconcile-secret";
const RUN = Date.now();
const ACCOUNT = `IGR-${RUN}`;
const BUYER = `IGSID-R-${RUN}`;
const MIN = 60_000;

describe.skipIf(!isDisposableDb)("Instagram's conversations re-read (local db)", () => {
  const previousSecret = process.env.META_APP_SECRET;
  let prisma: typeof import("@server/shared/prisma").prisma;
  let orgId = "";
  let connectionId = "";
  const now = new Date();
  const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * MIN);

  let pages: ReadConversation[][] = [];
  let refuse: string | null = null;
  const calls: Array<string | null> = [];
  const fake = {
    async conversations(_access: { token: string; accountId: string }, after: string | null) {
      calls.push(after);
      if (refuse) {
        const { MetaError } = await import("@server/channels/providers/meta/errors");
        throw new MetaError(refuse as never, "ig.read-conversations");
      }
      const index = after ? Number(after) : 0;
      return { conversations: pages[index] ?? [], after: index + 1 < pages.length ? String(index + 1) : null };
    },
  } as unknown as InstagramMessaging;

  const message = (mid: string, minutesAgo: number, text: string, from = BUYER, to = ACCOUNT) => ({
    id: mid,
    created_time: at(minutesAgo).toISOString(),
    from: { id: from },
    to: { data: [{ id: to }] },
    message: text,
  });

  async function reconcile(since: Date, more: { after?: string; sweepStartedAt?: Date } = {}) {
    const { instagramReconcileService } = await import("@server/channels/instagram-reconcile.service");
    const { metaDrainService } = await import("@server/channels/meta-drain.service");
    const outcome = await instagramReconcileService({ messaging: fake }).reconcile(connectionId, { since, ...more }, now);
    await metaDrainService.drain(connectionId);
    return outcome;
  }

  async function messages() {
    const conversation = await prisma.conversation.findUnique({ where: { orgId_platform_threadKey: { orgId, platform: "instagram", threadKey: `dm:${BUYER}` } } });
    if (!conversation) return [];
    const rows = await prisma.message.findMany({ where: { conversationId: conversation.id }, orderBy: [{ sentAt: "asc" }, { id: "asc" }] });
    return rows.map((row) => [row.platformMessageId, row.direction, row.author]);
  }

  async function deliver(mid: string, minutesAgo: number, text: string) {
    const { metaIntakeService } = await import("@server/channels/meta-intake.service");
    const { metaDrainService } = await import("@server/channels/meta-drain.service");
    const raw = Buffer.from(
      JSON.stringify({
        object: "instagram",
        entry: [{ id: ACCOUNT, time: at(minutesAgo).getTime(), messaging: [{ sender: { id: BUYER }, recipient: { id: ACCOUNT }, timestamp: at(minutesAgo).getTime(), message: { mid, text } }] }],
      }),
    );
    expect((await metaIntakeService.receive("instagram", raw, `sha256=${createHmac("sha256", SECRET).update(raw).digest("hex")}`)).kind).toBe("accepted");
    await metaDrainService.drain(connectionId);
  }

  const reconcileJobs = () =>
    prisma.$queryRawUnsafe<Array<{ since: string; after: string | null; sweep: string | null }>>(
      `SELECT data->'payload'->>'since' AS since, data->'payload'->>'after' AS after, data->'payload'->>'sweepStartedAt' AS sweep
       FROM pgboss.job WHERE data->>'type' = 'channels.ig-reconcile' AND data->'payload'->>'connectionId' = $1 ORDER BY created_on`,
      connectionId,
    );
  const clearJobs = () =>
    prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->>'type' = 'channels.ig-reconcile' AND data->'payload'->>'connectionId' = $1`, connectionId);

  beforeAll(async () => {
    process.env.META_APP_SECRET = SECRET;
    ({ prisma } = await import("@server/shared/prisma"));
    const { encryptSecret } = await import("@server/shared/crypto");
    const { FEATURE } = await import("@server/subscriptions/feature-access.types");
    const org = await prisma.org.create({
      data: { code: `IGR-${RUN}`, handle: `igr${RUN}`, name: "Instagram reconcile shop", email: `igr-${RUN}@example.invalid` },
      select: { id: true },
    });
    orgId = org.id;
    await prisma.orgFeature.create({ data: { orgId, feature: FEATURE.SOCIAL_SELLING, enabled: true } });
    connectionId = (
      await prisma.channelConnection.create({
        data: { orgId, channel: "instagram", state: "CONNECTED", accessToken: encryptSecret("IGtoken"), externalAccountId: ACCOUNT },
        select: { id: true },
      })
    ).id;
    await import("@server/inbox/inbox.sinks");
    await import("@server/channels/channels.sinks");
  });

  afterAll(async () => {
    if (previousSecret === undefined) delete process.env.META_APP_SECRET;
    else process.env.META_APP_SECRET = previousSecret;
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = $1`, orgId);
    await prisma.metaEvent.deleteMany({ where: { connectionId } });
    await prisma.conversation.deleteMany({ where: { orgId } });
    await prisma.channelConnection.deleteMany({ where: { orgId } });
    await prisma.orgDataKey.deleteMany({ where: { orgId } });
    await prisma.org.deleteMany({ where: { id: orgId } });
  });

  it("a message whose webhook never came appears after the re-read, once, beside the one that did (spec A6)", async () => {
    await deliver(`m1-${RUN}`, 30, "price?");
    expect(await messages()).toEqual([[`m1-${RUN}`, "IN", "PERSON"]]);
    // The buyer's webhook arrived, so a re-read was queued to start from just before it.
    expect(await reconcileJobs()).toEqual([{ since: new Date(at(30).getTime() - 5 * MIN).toISOString(), after: null, sweep: null }]);
    // Another message while it waits joins that chain rather than starting a second.
    await deliver(`m1b-${RUN}`, 29, "hello?");
    expect((await reconcileJobs()).length).toBe(1);

    pages = [
      [
        {
          id: "conv-1",
          updatedAt: at(10),
          messages: [message(`m2-${RUN}`, 10, "in M?"), message(`m1-${RUN}`, 30, "price?"), message(`m0-${RUN}`, 20, "₹900", ACCOUNT, BUYER)],
        },
      ],
    ];
    const first = await reconcile(at(45));
    expect(first).toMatchObject({ outcome: "read", stored: 2, read: 3, next: true });
    expect(await messages()).toEqual([
      [`m1-${RUN}`, "IN", "PERSON"],
      [`m1b-${RUN}`, "IN", "PERSON"],
      [`m0-${RUN}`, "OUT", "APP"],
      [`m2-${RUN}`, "IN", "PERSON"],
    ]);

    // Read again: nothing new is stored, nothing new appears.
    expect(await reconcile(at(45))).toMatchObject({ outcome: "read", stored: 0 });
    expect((await messages()).length).toBe(4);
  });

  it("a message re-read after its raw event aged out still lands once: the inbox keys it by Meta's id too (spec A6)", async () => {
    await prisma.metaEvent.deleteMany({ where: { connectionId } });
    expect(await reconcile(at(45))).toMatchObject({ outcome: "read", stored: 3 });
    expect((await messages()).length).toBe(4);
  });

  it("reads page after page until a conversation is older than the cursor, and stops the chain after 7 quiet days", async () => {
    calls.length = 0;
    pages = [
      [{ id: "conv-a", updatedAt: at(5), messages: [] }],
      [{ id: "conv-b", updatedAt: at(60), messages: [] }],
      [{ id: "conv-c", updatedAt: at(120), messages: [] }],
    ];
    expect(await reconcile(at(30))).toMatchObject({ outcome: "read", next: true });
    expect(calls).toEqual([null, "1"]);

    pages = [[{ id: "conv-old", updatedAt: at(8 * 24 * 60), messages: [] }]];
    expect(await reconcile(at(30))).toMatchObject({ outcome: "read", stored: 0, next: false });
    pages = [];
    expect(await reconcile(at(30))).toMatchObject({ outcome: "read", next: false });
  });

  it("a read that failed keeps its cursor, so what it would have found is read next time; a week of failures ends the chain", async () => {
    await clearJobs();
    refuse = "unavailable";
    expect(await reconcile(at(45))).toMatchObject({ outcome: "unavailable", next: true });
    expect(await reconcileJobs()).toEqual([{ since: at(45).toISOString(), after: null, sweep: null }]);
    await clearJobs();
    expect(await reconcile(at(7 * 24 * 60 + 1))).toMatchObject({ outcome: "unavailable", next: false });
    expect(await reconcileJobs()).toEqual([]);
    refuse = null;
  });

  it("a sweep cut short by its page limit goes on at once from Instagram's cursor; the next sweep starts from when this one did (spec R7)", async () => {
    await clearJobs();
    calls.length = 0;
    const { RECONCILE_MAX_PAGES: limit } = await import("@server/channels/instagram-reconcile.service");
    // A second apart, all inside the cursor, so only the page limit stops the run.
    pages = Array.from({ length: limit + 1 }, (_, i) => [{ id: `conv-${i}`, updatedAt: new Date(now.getTime() - i * 1000), messages: [] }]);
    const started = at(0);
    expect(await reconcile(at(30))).toMatchObject({ outcome: "read", truncated: true, next: true });
    expect(calls).toEqual([null, ...Array.from({ length: limit - 1 }, (_, i) => String(i + 1))]);
    expect(await reconcileJobs()).toEqual([{ since: at(30).toISOString(), after: String(limit), sweep: started.toISOString() }]);

    await clearJobs();
    calls.length = 0;
    expect(await reconcile(at(30), { after: String(limit), sweepStartedAt: started })).toMatchObject({ outcome: "read", truncated: false, next: true });
    expect(calls).toEqual([String(limit)]);
    expect(await reconcileJobs()).toEqual([{ since: new Date(started.getTime() - 5 * MIN).toISOString(), after: null, sweep: null }]);
    pages = [];
  });

  it("Meta refusing the read for message access puts the tab note up; the next message in takes it down (spec R8)", async () => {
    const { inboxRead } = await import("@server/inbox/inbox-read.service");
    expect((await inboxRead.list(orgId, { platform: "instagram" })).notes).toEqual([]);

    refuse = "permission";
    expect(await reconcile(at(30))).toMatchObject({ outcome: "messages-off", next: true });
    refuse = null;
    expect((await inboxRead.list(orgId, { platform: "instagram" })).notes).toEqual(["messages_off"]);
    expect((await inboxRead.search(orgId, "instagram", "zz")).notes).toEqual(["messages_off"]);

    await deliver(`m3-${RUN}`, -1, "still there?");
    expect((await inboxRead.list(orgId, { platform: "instagram" })).notes).toEqual([]);

    // A read Instagram answers proves access is back too, without waiting for a buyer.
    refuse = "permission";
    await reconcile(at(30));
    refuse = null;
    expect((await inboxRead.list(orgId, { platform: "instagram" })).notes).toEqual(["messages_off"]);
    expect(await reconcile(at(30))).toMatchObject({ outcome: "read" });
    expect((await inboxRead.list(orgId, { platform: "instagram" })).notes).toEqual([]);
  });

  it("a lost connection or a shop without Social selling ends the chain without calling Instagram", async () => {
    calls.length = 0;
    const { FEATURE } = await import("@server/subscriptions/feature-access.types");
    await prisma.orgFeature.update({ where: { orgId_feature: { orgId, feature: FEATURE.SOCIAL_SELLING } }, data: { enabled: false } });
    expect(await reconcile(at(30))).toEqual({ outcome: "stopped" });
    await prisma.orgFeature.update({ where: { orgId_feature: { orgId, feature: FEATURE.SOCIAL_SELLING } }, data: { enabled: true } });

    refuse = "auth";
    expect(await reconcile(at(30))).toEqual({ outcome: "stopped" });
    refuse = null;
    expect(calls).toEqual([null]);

    await prisma.channelConnection.update({ where: { id: connectionId }, data: { state: "DISCONNECTED", accessToken: null, messagesOffAt: now } });
    expect(await reconcile(at(30))).toEqual({ outcome: "stopped" });
    // A disconnected account has its own Reconnect box; the access note would be one note too many.
    expect((await (await import("@server/inbox/inbox-read.service")).inboxRead.list(orgId, { platform: "instagram" })).notes).toEqual([]);
  });
});
