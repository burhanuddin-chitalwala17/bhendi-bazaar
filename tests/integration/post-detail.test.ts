/**
 * What the Posts page and the post detail read and do (social-selling/post-composer unit 4; spec A3, A4, R8, R10,
 * Q13, Q18, Q22): a failed place's Publish now, the detail's destinations, pictures and canceller, and the
 * composer's places. The plugs are fakes registered here, as in post-waiting.test.ts.
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import type { DestinationToPublish, PublishOutcome } from "@server/social/destinations";

type Kind = "IG_FEED" | "IG_STORY" | "WA_STATUS";

describe.skipIf(!isDisposableDb)("post detail and Publish now (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let postService: typeof import("@server/social/post.service").postService;
  let postPublishService: typeof import("@server/social/post-publish.service").postPublishService;
  let postReleaseService: typeof import("@server/social/post-release.service").postReleaseService;
  let postsRead: typeof import("@server/social/posts.read").postsRead;
  let fx: Awaited<ReturnType<typeof ensureFixtures>>;
  const stamp = `detail-${Date.now().toString(36)}`;
  const assets: string[] = [];
  let product: string;

  let instagramConnected = false;
  let feedAnswer: (d: DestinationToPublish) => Promise<PublishOutcome>;
  const published: DestinationToPublish[] = [];

  const SIX_PM = "2026-11-28T18:00";
  const SIX_PM_UTC = new Date("2026-11-28T12:30:00.000Z");
  const BEFORE_SIX = new Date("2026-11-28T10:00:00.000Z");

  async function draftOf(caption: string, destinations: Kind[]) {
    return await postService.createDraft(fx.orgId, fx.userId, { caption: `${stamp} ${caption}`, mediaIds: assets.slice(0, 2), productIds: [product], destinations });
  }

  async function schedule(caption: string, destinations: Kind[], at: string | null = SIX_PM, now = BEFORE_SIX) {
    const post = await draftOf(caption, destinations);
    return await postService.schedule(fx.orgId, post.id, { version: post.version, caption: post.caption, mediaIds: post.mediaIds, productIds: post.productIds, destinations: post.destinations, at }, now);
  }

  const rows = async (postId: string) =>
    Object.fromEntries(
      (await prisma.postDestination.findMany({ where: { postId }, select: { id: true, kind: true, state: true, offeredAt: true } })).map((d) => [d.kind, d]),
    );
  const postOf = async (postId: string) => await prisma.post.findUniqueOrThrow({ where: { id: postId }, select: { state: true, version: true, scheduledAt: true, caption: true, priceAcceptedVersion: true } });

  const dueJobs = async (postId: string) =>
    await prisma.$queryRaw<Array<{ version: number }>>`
      SELECT (data->'payload'->>'version')::int AS version FROM pgboss.job
      WHERE data->>'type' = 'social.publish-due' AND data->'payload'->>'postId' = ${postId} ORDER BY created_on`;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ postService } = await import("@server/social/post.service"));
    ({ postPublishService } = await import("@server/social/post-publish.service"));
    ({ postReleaseService } = await import("@server/social/post-release.service"));
    ({ postsRead } = await import("@server/social/posts.read"));
    const { registerDestinationPlug, resetDestinationPlugs } = await import("@server/social/destinations");
    fx = await ensureFixtures();
    for (let i = 0; i < 2; i++) {
      const row = await prisma.mediaAsset.create({
        data: { orgId: fx.orgId, kind: "IMAGE", ref: `https://media.test/${stamp}/${i}`, source: "UPLOAD", state: "READY" },
        select: { id: true },
      });
      assets.push(row.id);
    }
    product = (
      await prisma.product.create({
        data: { slug: stamp, name: `${stamp} piece`, description: "Created by tests/integration/post-detail.test.ts", price: 10_000, categoryId: fx.categoryId, orgId: fx.orgId, thumbnail: "/brand/bhendi-bazaar.png" },
        select: { id: true },
      })
    ).id;
    resetDestinationPlugs();
    for (const kind of ["IG_FEED", "IG_STORY"] as const) {
      registerDestinationPlug({
        kind,
        accepts: () => true,
        fieldsSchema: z.object({}).passthrough(),
        connectionNeeded: async () => !instagramConnected,
        publish: async (d) => {
          published.push(d);
          return instagramConnected ? await feedAnswer(d) : { result: "waiting" };
        },
      });
    }
    registerDestinationPlug({
      kind: "WA_STATUS",
      accepts: () => true,
      fieldsSchema: z.object({}),
      connectionNeeded: async () => false,
      publish: async () => ({ result: "ready" }),
    });
  });

  beforeEach(() => {
    instagramConnected = false;
    published.length = 0;
    feedAnswer = async (d) => ({ result: "published", platformId: `ig-${d.id}`, permalink: `https://instagram.test/p/${d.id}` });
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    if (!prisma) return;
    const { resetDestinationPlugs } = await import("@server/social/destinations");
    resetDestinationPlugs();
    const ids = (await prisma.post.findMany({ where: { caption: { contains: stamp } }, select: { id: true } })).map((p) => p.id);
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'social.publish-due' AND data->'payload'->>'postId' = ANY(${ids})`;
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'social.post-sweep'`;
    const destinationKeys = (await prisma.postDestination.findMany({ where: { postId: { in: ids } }, select: { id: true } })).map((d) => `post-due:${d.id}`);
    const events = await prisma.notificationEvent.findMany({
      where: { OR: [{ eventKey: { in: destinationKeys } }, ...ids.map((id) => ({ eventKey: { startsWith: `post-held:${id}:` } }))] },
      select: { eventKey: true },
    });
    const keys = events.map((e) => e.eventKey);
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'notify.deliver' AND data->'payload'->>'deliveryId' IN (SELECT id FROM "Delivery" WHERE "eventKey" = ANY(${keys}))`;
    await prisma.delivery.deleteMany({ where: { eventKey: { in: keys } } });
    await prisma.notificationEvent.deleteMany({ where: { eventKey: { in: keys } } });
    await prisma.postDestination.deleteMany({ where: { postId: { in: ids } } });
    await prisma.post.deleteMany({ where: { id: { in: ids } } });
    await prisma.product.deleteMany({ where: { id: product } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assets } } });
  });

  async function failedFeed() {
    instagramConnected = true;
    feedAnswer = async () => ({ result: "failed", code: "IG_REFUSED", text: "Instagram refused this picture's size.", temporary: false });
    const post = await schedule("refused", ["IG_FEED", "WA_STATUS"]);
    await postPublishService.publishDue(post.id, post.version, SIX_PM_UTC);
    return post;
  }

  it("a failed place's Publish now tries it again alone; the Status keeps what it did (spec A3, Q22)", async () => {
    const post = await failedFeed();
    const before = await rows(post.id);
    expect(before.IG_FEED.state).toBe("FAILED");
    expect(before.WA_STATUS.state).toBe("READY");
    expect((await postOf(post.id)).state).toBe("DONE");

    feedAnswer = async (d) => ({ result: "published", platformId: `ig-${d.id}`, permalink: `https://instagram.test/p/${d.id}` });
    const result = await postReleaseService.release(fx.orgId, { destinationIds: [before.IG_FEED.id], at: null, asIs: false }, SIX_PM_UTC);
    expect(result).toEqual({ released: [post.id], skipped: [] });
    const released = await postOf(post.id);
    expect(released).toMatchObject({ state: "SCHEDULED", version: post.version + 1 });
    expect((await dueJobs(post.id)).map((j) => j.version)).toContain(post.version + 1);

    await postPublishService.publishDue(post.id, released.version, SIX_PM_UTC);
    const after = await rows(post.id);
    expect(after.IG_FEED.state).toBe("PUBLISHED");
    expect(after.WA_STATUS.state).toBe("READY");
    const detail = await postsRead.detail(fx.orgId, post.id);
    expect(detail.destinations.find((d) => d.kind === "IG_FEED")).toMatchObject({ state: "PUBLISHED", errorText: null });
  });

  it("Publish now waits for Reconnect when the failed place's platform went away (Q22)", async () => {
    const post = await failedFeed();
    instagramConnected = false;
    const feed = (await rows(post.id)).IG_FEED;
    await expect(postReleaseService.release(fx.orgId, { destinationIds: [feed.id], at: null, asIs: false }, SIX_PM_UTC)).rejects.toThrow(
      "Connect its account first, then post it.",
    );
    expect((await rows(post.id)).IG_FEED.state).toBe("FAILED");
  });

  it("a place that did not fail is never released again (spec R10, Q22)", async () => {
    const post = await failedFeed();
    const status = (await rows(post.id)).WA_STATUS;
    await expect(postReleaseService.release(fx.orgId, { destinationIds: [status.id], at: null, asIs: false }, SIX_PM_UTC)).rejects.toThrow(
      "This post isn't waiting for you anymore.",
    );
    expect((await postOf(post.id)).state).toBe("DONE");
  });

  it("the detail names each place's state, a picture that left the library, and who cancelled it (spec A4, Q18)", async () => {
    const extra = await prisma.mediaAsset.create({
      data: { orgId: fx.orgId, kind: "IMAGE", ref: `https://media.test/${stamp}/gone`, source: "UPLOAD", state: "READY" },
      select: { id: true },
    });
    assets.push(extra.id);
    const draft = await postService.createDraft(fx.orgId, fx.userId, { caption: `${stamp} gone`, mediaIds: [assets[0], extra.id], productIds: [product], destinations: ["IG_FEED"] });
    await prisma.mediaAsset.update({ where: { id: extra.id }, data: { state: "FAILED" } });

    const detail = await postsRead.detail(fx.orgId, draft.id);
    expect(detail.media).toEqual([
      { id: assets[0], kind: "IMAGE", src: `https://media.test/${stamp}/0`, missing: false, aiMade: false },
      { id: extra.id, kind: "OTHER", src: null, missing: true, aiMade: false },
    ]);
    expect(detail.products).toEqual([{ id: product, name: `${stamp} piece` }]);
    expect(detail.destinations).toEqual([expect.objectContaining({ kind: "IG_FEED", state: "DRAFT" })]);
    expect(detail.cancelledBy).toBeNull();

    const scheduled = await schedule("to cancel", ["IG_FEED"]);
    await postService.cancel(fx.orgId, fx.userId, scheduled.id);
    const cancelled = await postsRead.detail(fx.orgId, scheduled.id);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: fx.userId }, select: { name: true } });
    expect(cancelled).toMatchObject({ post: { state: "CANCELLED" }, cancelledBy: user.name });
    expect(cancelled.destinations[0].state).toBe("CANCELLED");
  });

  it("another shop's post is not found", async () => {
    const post = await draftOf("mine", ["IG_FEED"]);
    await expect(postsRead.detail("org-that-is-not-this-one", post.id)).rejects.toThrow("Post not found");
  });

  it("the composer is told each place's connection and the last post's places (Q13, ux.md First use)", async () => {
    await schedule("last", ["IG_STORY", "WA_STATUS"]);
    expect(await postsRead.composerContext(fx.orgId)).toEqual({
      connected: { IG_FEED: false, IG_STORY: false, WA_STATUS: true },
      lastDestinations: ["IG_STORY", "WA_STATUS"],
    });
    instagramConnected = true;
    expect((await postsRead.composerContext(fx.orgId)).connected).toEqual({ IG_FEED: true, IG_STORY: true, WA_STATUS: true });
  });
});
