/**
 * The Instagram plugs against a real schema (social-selling/instagram-publishing unit 2; TRD D2, D4, D6;
 * spec A4, A5, R6): the due job publishes through the plug, which keeps its container on the
 * destination so a retry after Instagram posted records the post instead of posting again. Instagram is
 * a fake behind the real Graph client's transport; the library's renditions are stubbed.
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("instagram publishing (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let postService: typeof import("@server/social/post.service").postService;
  let postPublishService: typeof import("@server/social/post-publish.service").postPublishService;
  let fx: Awaited<ReturnType<typeof ensureFixtures>>;
  const stamp = `igpub-${Date.now().toString(36)}`;
  /** The connected account's own node: every call names it under Unified login (connect-instagram D6). */
  const ACCOUNT = `/${stamp}-ig`;
  const assets: string[] = [];
  let connectionId = "";

  /** Instagram as the fake sees it: containers made, what each says, posts on the account. */
  const ig = {
    containers: [] as Array<{ id: string; params: Record<string, string>; status: string }>,
    posts: [] as Array<{ id: string; caption: string; timestamp: string }>,
    publishCalls: 0,
    quotaUsed: 0,
    /** The next media_publish posts, then its answer is lost; the status read after it fails too. */
    loseNextAnswer: false,
    failStatusOnce: false,
    /** Every call answers Meta's expired-token error. */
    tokenRevoked: false,
  };

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  async function transport(url: string, init: RequestInit): Promise<Response> {
    const { pathname, searchParams } = new URL(url);
    const path = pathname.replace(/^\/v[\d.]+/, "");
    const form = new URLSearchParams(typeof init.body === "string" ? init.body : "");
    if (ig.tokenRevoked) return json({ error: { code: 190, message: "Error validating access token" } }, 400);
    if (init.method === "POST" && path === `${ACCOUNT}/media`) {
      const id = `ctr-${ig.containers.length + 1}`;
      ig.containers.push({ id, params: Object.fromEntries(form), status: "FINISHED" });
      return json({ id });
    }
    if (init.method === "POST" && path === `${ACCOUNT}/media_publish`) {
      ig.publishCalls += 1;
      const container = ig.containers.find((c) => c.id === form.get("creation_id"));
      if (!container || container.status === "PUBLISHED") return json({ error: { code: 9007, message: "already published" } }, 400);
      container.status = "PUBLISHED";
      const id = `media-${ig.posts.length + 1}`;
      ig.posts.unshift({ id, caption: container.params.caption ?? "", timestamp: new Date().toISOString() });
      if (ig.loseNextAnswer) {
        ig.loseNextAnswer = false;
        ig.failStatusOnce = true;
        throw new TypeError("fetch failed: socket hang up");
      }
      return json({ id });
    }
    if (path === `${ACCOUNT}/content_publishing_limit`) return json({ data: [{ quota_usage: ig.quotaUsed, config: { quota_total: 50, quota_duration: 86400 } }] });
    if (path === `${ACCOUNT}/media`) return json({ data: ig.posts.map((p) => ({ ...p, permalink: `https://www.instagram.com/p/${p.id}/` })) });
    if (searchParams.get("fields") === "status_code") {
      if (ig.failStatusOnce) {
        ig.failStatusOnce = false;
        return json({ error: { code: 2, message: "Service temporarily unavailable" } }, 503);
      }
      return json({ status_code: ig.containers.find((c) => path === `/${c.id}`)?.status ?? "EXPIRED" });
    }
    if (searchParams.get("fields") === "permalink") return json({ permalink: `https://www.instagram.com/p${path}/` });
    return json({ error: { code: 100, message: "unknown path" } }, 400);
  }

  async function asset() {
    const row = await prisma.mediaAsset.create({
      data: { orgId: fx.orgId, kind: "IMAGE", ref: `https://media.test/${stamp}/${assets.length}`, source: "UPLOAD", state: "READY" },
      select: { id: true },
    });
    assets.push(row.id);
    return row.id;
  }

  async function scheduled(caption: string) {
    const pictures = [await asset(), await asset()];
    const draft = await postService.createDraft(fx.orgId, fx.userId, { caption: `${stamp} ${caption}`, mediaIds: pictures, productIds: [], destinations: ["IG_FEED"] });
    return await postService.schedule(fx.orgId, draft.id, { version: draft.version, caption: draft.caption, mediaIds: pictures, productIds: [], destinations: ["IG_FEED"], at: null });
  }

  const destination = async (postId: string) =>
    await prisma.postDestination.findFirstOrThrow({
      where: { postId, kind: "IG_FEED" },
      select: { state: true, platformId: true, permalink: true, errorCode: true, errorText: true, attempts: true, containerId: true },
    });

  beforeAll(async () => {
    vi.stubEnv("CREDENTIAL_KEYS", `1:${"0".repeat(64)}`);
    vi.stubEnv("META_APP_SECRET", "instagram-publishing-secret");
    ({ prisma } = await import("@server/shared/prisma"));
    ({ postService } = await import("@server/social/post.service"));
    ({ postPublishService } = await import("@server/social/post-publish.service"));
    const { registerDestinationPlug, resetDestinationPlugs } = await import("@server/social/destinations");
    const { instagramPlugs, instagramPublisherDeps } = await import("@server/channels/instagram-publish.service");
    const { instagramContent } = await import("@server/channels/providers/meta/instagram-content");
    const { createGraphClient } = await import("@server/channels/providers/meta/graph-client");
    const { encryptSecret } = await import("@server/shared/crypto");
    fx = await ensureFixtures();

    await prisma.channelConnection.deleteMany({ where: { orgId: fx.orgId, channel: "instagram" } });
    const row = await prisma.channelConnection.create({
      data: { orgId: fx.orgId, channel: "instagram", state: "CONNECTED", externalAccountId: `${stamp}-ig`, accessToken: encryptSecret("ig-token-publish"), connectedById: fx.userId },
      select: { id: true },
    });
    connectionId = row.id;

    // Importing the service registered the real plugs; these are the same plugs with Instagram faked.
    resetDestinationPlugs();
    const deps = instagramPublisherDeps({
      content: instagramContent(createGraphClient({ transport, appSecret: () => "instagram-publishing-secret" })),
      media: async (_org, _kind, _aspect, ids) => ({ ok: true, media: ids.map((id) => ({ kind: "IMAGE" as const, url: `https://media.test/${id}.jpg` })) }),
      hasPlan: async () => true,
      sleep: async () => undefined,
    });
    for (const plug of instagramPlugs(deps)) registerDestinationPlug(plug);
  });

  beforeEach(() => {
    ig.containers.length = 0;
    ig.posts.length = 0;
    ig.publishCalls = 0;
    ig.quotaUsed = 0;
    ig.loseNextAnswer = false;
    ig.failStatusOnce = false;
    ig.tokenRevoked = false;
  });

  afterAll(async () => {
    if (!prisma) return;
    const { resetDestinationPlugs } = await import("@server/social/destinations");
    resetDestinationPlugs();
    vi.unstubAllEnvs();
    const ids = (await prisma.post.findMany({ where: { caption: { startsWith: stamp } }, select: { id: true } })).map((p) => p.id);
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'social.publish-due' AND data->'payload'->>'postId' = ANY(${ids})`;
    await prisma.postDestination.deleteMany({ where: { postId: { in: ids } } });
    await prisma.post.deleteMany({ where: { id: { in: ids } } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assets } } });
    await prisma.connectionLane.deleteMany({ where: { connectionId } });
    await prisma.channelConnection.deleteMany({ where: { id: connectionId } });
  });

  it("publishes a two-picture feed post once, keeping its container, with the post's link (spec A1, D2)", async () => {
    const post = await scheduled("two pictures #eid");
    await postPublishService.publishDue(post.id, post.version);
    const row = await destination(post.id);
    expect(row).toMatchObject({ state: "PUBLISHED", platformId: "media-1", permalink: "https://www.instagram.com/p/media-1/", attempts: 1, containerId: "ctr-3" });
    expect(ig.containers.map((c) => c.params.media_type ?? "child")).toEqual(["child", "child", "CAROUSEL"]);
    expect(ig.posts).toHaveLength(1);
  });

  it("a retried job after Instagram posted but the answer was lost records the post and leaves one on Instagram (spec A4)", async () => {
    const post = await scheduled("lost answer");
    ig.loseNextAnswer = true;
    await expect(postPublishService.publishDue(post.id, post.version)).rejects.toThrow(/try again/);
    const first = await destination(post.id);
    expect(first).toMatchObject({ state: "QUEUED", attempts: 1, containerId: "ctr-3", errorCode: "IG_TEMPORARY" });

    await postPublishService.publishDue(post.id, post.version);
    expect(await destination(post.id)).toMatchObject({ state: "PUBLISHED", platformId: "media-1", permalink: "https://www.instagram.com/p/media-1/", attempts: 2 });
    expect(ig.posts).toHaveLength(1);
    expect(ig.publishCalls).toBe(1);
    expect(ig.containers).toHaveLength(3);
  });

  it("with the daily allowance used the destination fails at once with when to try, and is not retried (spec A5)", async () => {
    ig.quotaUsed = 50;
    const post = await scheduled("over the limit");
    await postPublishService.publishDue(post.id, post.version);
    const row = await destination(post.id);
    expect(row).toMatchObject({ state: "FAILED", errorCode: "IG_DAILY_LIMIT", attempts: 1 });
    expect(row.errorText).toMatch(/^Instagram's daily limit reached\. Try after \d{1,2}:\d{2} [ap]m (today|tomorrow)\.$/);
    expect(ig.containers).toHaveLength(0);
  });

  it("another run holding the account's publish lane leaves the destination to retry, posting nothing (A-D9)", async () => {
    const { connectionLaneRepository, LANE } = await import("@server/channels/connection-lane.repository");
    expect(await connectionLaneRepository.claim(connectionId, LANE.PUBLISH, "other-run", 60)).toBe(true);
    try {
      const post = await scheduled("lane busy");
      await expect(postPublishService.publishDue(post.id, post.version)).rejects.toThrow(/try again/);
      expect(await destination(post.id)).toMatchObject({ state: "QUEUED", errorCode: "IG_BUSY" });
      expect(ig.containers).toHaveLength(0);
    } finally {
      await connectionLaneRepository.expire(connectionId, LANE.PUBLISH);
    }
  });

  it("access refused while publishing turns the card to reconnect and the post waits for it (spec R6)", async () => {
    const post = await scheduled("revoked");
    ig.tokenRevoked = true;
    try {
      await postPublishService.publishDue(post.id, post.version);
      expect((await destination(post.id)).state).toBe("WAITING");
      expect(await prisma.channelConnection.findUniqueOrThrow({ where: { id: connectionId }, select: { state: true } })).toEqual({ state: "NEEDS_RECONNECT" });
      expect(ig.containers).toHaveLength(0);
    } finally {
      await prisma.channelConnection.update({ where: { id: connectionId }, data: { state: "CONNECTED", lastErrorCode: null, lastErrorAt: null } });
    }
  });
  it("a container is kept only over the claim that made it; a run whose claim was taken over is told no (A-D8)", async () => {
    const { postDestinationRepository } = await import("@server/social/post-destination.repository");
    const post = await scheduled("claim taken");
    const row = await prisma.postDestination.findFirstOrThrow({ where: { postId: post.id, kind: "IG_FEED" }, select: { id: true } });
    const first = new Date("2026-11-30T05:00:00.000Z");
    const later = new Date("2026-11-30T05:20:00.000Z");
    expect(await postDestinationRepository.claim(row.id, first, new Date(first.getTime() - 900_000))).toBe(true);
    expect(await postDestinationRepository.claim(row.id, later, new Date(later.getTime() - 900_000))).toBe(true);
    expect(await postDestinationRepository.recordContainer(row.id, first, "ctr-stale", first)).toBe(false);
    expect(await postDestinationRepository.recordContainer(row.id, later, "ctr-live", later)).toBe(true);
    expect((await destination(post.id)).containerId).toBe("ctr-live");
  });
});
