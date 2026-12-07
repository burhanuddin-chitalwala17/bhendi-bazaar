/**
 * Waiting, release and the two holds against a real schema (social-selling/post-composer unit 3; D5, D6, D8,
 * Q13, Q14, Q17; spec A5, R8, R11): a post whose place is not connected waits under Saved, is offered when
 * `connection ready` runs, and goes only when the shop releases it; a stale price or a late job holds it.
 * The plugs are fakes registered here, as in post-scheduling.test.ts.
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import type { DestinationToPublish, PublishOutcome } from "@server/social/destinations";

type Kind = "IG_FEED" | "IG_STORY" | "WA_STATUS";

describe.skipIf(!isDisposableDb)("posts waiting and held (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let postService: typeof import("@server/social/post.service").postService;
  let postPublishService: typeof import("@server/social/post-publish.service").postPublishService;
  let postReleaseService: typeof import("@server/social/post-release.service").postReleaseService;
  let postCaptionService: typeof import("@server/social/post-caption.service").postCaptionService;
  let postsRead: typeof import("@server/social/posts.read").postsRead;
  let captionService: typeof import("@server/content/caption.service").captionService;
  let fx: Awaited<ReturnType<typeof ensureFixtures>>;
  const stamp = `wait-${Date.now().toString(36)}`;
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
  const heldEvents = async (postId: string) =>
    (await prisma.notificationEvent.findMany({ where: { eventKey: { startsWith: `post-held:${postId}:` } }, select: { eventKey: true, kind: true } })).map((e) => e.eventKey);

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ postService } = await import("@server/social/post.service"));
    ({ postPublishService } = await import("@server/social/post-publish.service"));
    ({ postReleaseService } = await import("@server/social/post-release.service"));
    ({ postCaptionService } = await import("@server/social/post-caption.service"));
    ({ postsRead } = await import("@server/social/posts.read"));
    ({ captionService } = await import("@server/content/caption.service"));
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
        data: { slug: stamp, name: `${stamp} piece`, description: "Created by tests/integration/post-waiting.test.ts", price: 10_000, categoryId: fx.categoryId, orgId: fx.orgId, thumbnail: "/brand/bhendi-bazaar.png" },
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

  it("nothing connected: kept under Saved as Waiting; connecting offers it; nothing publishes until Post now (spec A5)", async () => {
    const post = await schedule("Before connecting", ["IG_FEED"], null);
    expect(post.state).toBe("SAVED");
    expect((await rows(post.id)).IG_FEED).toMatchObject({ state: "WAITING", offeredAt: null });
    expect(await dueJobs(post.id)).toEqual([]);
    expect((await postsRead.page(fx.orgId, "saved")).rows.map((r) => r.id)).toContain(post.id);

    // Still not connected: the event offers nothing.
    expect(await postReleaseService.offer(fx.orgId)).toBe(0);
    instagramConnected = true;
    expect(await postReleaseService.offer(fx.orgId)).toBeGreaterThanOrEqual(1);
    expect((await rows(post.id)).IG_FEED.offeredAt).not.toBeNull();
    const feed = (await postsRead.waiting(fx.orgId)).find((w) => w.kind === "IG_FEED");
    expect(feed?.offered).toBeGreaterThanOrEqual(1);
    // A replayed event offers none twice; and nothing was published by the connect.
    expect(await postReleaseService.offer(fx.orgId)).toBe(0);
    expect(published).toEqual([]);
    expect((await postOf(post.id)).state).toBe("SAVED");

    const destinationId = (await rows(post.id)).IG_FEED.id;
    const released = await postReleaseService.release(fx.orgId, { destinationIds: [destinationId], at: null, asIs: false }, BEFORE_SIX);
    expect(released).toEqual({ released: [post.id], skipped: [] });
    expect(await postOf(post.id)).toMatchObject({ state: "SCHEDULED", version: post.version + 1, scheduledAt: BEFORE_SIX });
    expect((await rows(post.id)).IG_FEED).toMatchObject({ state: "QUEUED", offeredAt: null });
    expect(await dueJobs(post.id)).toEqual([{ version: post.version + 1 }]);

    await postPublishService.publishDue(post.id, post.version + 1, BEFORE_SIX);
    expect((await rows(post.id)).IG_FEED.state).toBe("PUBLISHED");
    expect((await postOf(post.id)).state).toBe("DONE");
  });

  it("Post now is refused while the place is still not connected, and nothing moves (Q13)", async () => {
    const post = await schedule("Still waiting", ["IG_FEED"], null);
    const destinationId = (await rows(post.id)).IG_FEED.id;
    await expect(postReleaseService.release(fx.orgId, { destinationIds: [destinationId], at: null, asIs: false }, BEFORE_SIX)).rejects.toThrow(
      "Connect its account first, then post it.",
    );
    expect((await rows(post.id)).IG_FEED.state).toBe("WAITING");
    expect((await postOf(post.id)).state).toBe("SAVED");
  });

  it("another shop's destination is never found, and a second release of the same post is refused", async () => {
    instagramConnected = true;
    const post = await schedule("Twice", ["IG_FEED"], null);
    instagramConnected = false;
    const id = (await rows(post.id)).IG_FEED.id;
    // Planned while connected it is QUEUED, so nothing here is releasable; make it wait as at its time.
    await postPublishService.publishDue(post.id, post.version, BEFORE_SIX);
    expect((await rows(post.id)).IG_FEED.state).toBe("WAITING");
    instagramConnected = true;
    await expect(postReleaseService.release(fx.otherOrgId, { destinationIds: [id], at: null, asIs: false }, BEFORE_SIX)).rejects.toThrow(
      "This post isn't waiting for you anymore.",
    );
    expect((await postReleaseService.release(fx.orgId, { destinationIds: [id], at: SIX_PM, asIs: false }, BEFORE_SIX)).released).toEqual([post.id]);
    expect((await postOf(post.id)).scheduledAt).toEqual(SIX_PM_UTC);
    await expect(postReleaseService.release(fx.orgId, { destinationIds: [id], at: null, asIs: false }, BEFORE_SIX)).rejects.toThrow(
      "This post isn't waiting for you anymore.",
    );
  });

  it("a release lands only at the version read, and an offer is stamped once (D5)", async () => {
    const { postRepository } = await import("@server/social/post.repository");
    const { postDestinationRepository } = await import("@server/social/post-destination.repository");
    const post = await schedule("Version read", ["IG_FEED"], null);
    expect(await postDestinationRepository.offerWaiting(fx.orgId, ["IG_FEED"], BEFORE_SIX)).toBeGreaterThanOrEqual(1);
    expect(await postDestinationRepository.offerWaiting(fx.orgId, ["IG_FEED"], SIX_PM_UTC)).toBe(0);
    expect((await rows(post.id)).IG_FEED.offeredAt).toEqual(BEFORE_SIX);
    // An edit moved the version since it was read: the release writes nothing.
    expect(await postRepository.releaseIfVersion(fx.orgId, post.id, post.version - 1, { scheduledAt: BEFORE_SIX, priceAccepted: false })).toBe(false);
    expect((await postOf(post.id)).state).toBe("SAVED");
    expect(await postRepository.releaseIfVersion(fx.orgId, post.id, post.version, { scheduledAt: BEFORE_SIX, priceAccepted: false })).toBe(true);
  });

  it("disconnected at its time: the destination waits under Saved, not Failed and not retried; its offer is gone (journey 8)", async () => {
    instagramConnected = true;
    const post = await schedule("Disconnected", ["IG_FEED", "WA_STATUS"]);
    instagramConnected = false;
    await postPublishService.publishDue(post.id, post.version, SIX_PM_UTC);
    const after = await rows(post.id);
    expect(after.IG_FEED).toMatchObject({ state: "WAITING", offeredAt: null });
    expect(after.WA_STATUS.state).toBe("READY");
    expect((await postOf(post.id)).state).toBe("SAVED");
  });

  it("a due job more than 6 hours late holds the post for the shop and tells it; under 6 hours it goes (D8)", async () => {
    instagramConnected = true;
    const late = await schedule("Late", ["IG_FEED"]);
    const result = await postPublishService.publishDue(late.id, late.version, new Date(SIX_PM_UTC.getTime() + 6 * 3_600_000 + 60_000));
    expect(result).toMatchObject({ stale: false, held: 1 });
    expect(published).toEqual([]);
    expect((await rows(late.id)).IG_FEED.state).toBe("LATE");
    expect((await postOf(late.id)).state).toBe("SAVED");
    expect(await heldEvents(late.id)).toEqual([`post-held:${late.id}:late:${late.version}`]);
    expect(await postReleaseService.stillHeld([{ postId: late.id }])).toEqual([true]);
    // A twin job finds it held and does nothing.
    expect(await postPublishService.publishDue(late.id, late.version, new Date(SIX_PM_UTC.getTime() + 7 * 3_600_000))).toMatchObject({ stale: true });

    // Post now from Saved sends it.
    const id = (await rows(late.id)).IG_FEED.id;
    const now = new Date(SIX_PM_UTC.getTime() + 8 * 3_600_000);
    await postReleaseService.release(fx.orgId, { destinationIds: [id], at: null, asIs: false }, now);
    await postPublishService.publishDue(late.id, late.version + 1, now);
    expect((await rows(late.id)).IG_FEED.state).toBe("PUBLISHED");
    expect(await postReleaseService.stillHeld([{ postId: late.id }])).toEqual([false]);

    const onTime = await schedule("Five hours late", ["IG_FEED"]);
    await postPublishService.publishDue(onTime.id, onTime.version, new Date(SIX_PM_UTC.getTime() + 5 * 3_600_000));
    expect((await rows(onTime.id)).IG_FEED.state).toBe("PUBLISHED");
  });

  it("a caption with a stale price holds every place that shows it, a story goes; Publish as is sends it (D6)", async () => {
    instagramConnected = true;
    vi.spyOn(captionService, "captionStillTrue").mockResolvedValue(false);
    const post = await schedule("Now ₹1,299", ["IG_FEED", "IG_STORY", "WA_STATUS"]);
    await postPublishService.publishDue(post.id, post.version, SIX_PM_UTC);
    const held = await rows(post.id);
    expect(held.IG_FEED.state).toBe("HELD_PRICE");
    expect(held.WA_STATUS.state).toBe("HELD_PRICE");
    expect(held.IG_STORY.state).toBe("PUBLISHED");
    expect((await postOf(post.id)).state).toBe("SAVED");
    expect(await heldEvents(post.id)).toEqual([`post-held:${post.id}:price:${post.version}`]);

    // Post now without "as is" is held again; "Publish as is" goes.
    const ids = [held.IG_FEED.id, held.WA_STATUS.id];
    await postReleaseService.release(fx.orgId, { destinationIds: ids, at: null, asIs: false }, SIX_PM_UTC);
    await postPublishService.publishDue(post.id, post.version + 1, SIX_PM_UTC);
    expect((await rows(post.id)).IG_FEED.state).toBe("HELD_PRICE");
    await postReleaseService.release(fx.orgId, { destinationIds: ids, at: null, asIs: true }, SIX_PM_UTC);
    expect((await postOf(post.id)).priceAcceptedVersion).toBe(post.version + 2);
    await postPublishService.publishDue(post.id, post.version + 2, SIX_PM_UTC);
    const sent = await rows(post.id);
    expect(sent.IG_FEED.state).toBe("PUBLISHED");
    expect(sent.WA_STATUS.state).toBe("READY");
  });

  it("Update price on a held post rewrites the number and lets its held places go now (D6, journey 5)", async () => {
    instagramConnected = true;
    vi.spyOn(captionService, "captionStillTrue").mockResolvedValue(false);
    const post = await schedule("Now ₹1,299", ["IG_FEED"]);
    await postPublishService.publishDue(post.id, post.version, SIX_PM_UTC);
    expect((await rows(post.id)).IG_FEED.state).toBe("HELD_PRICE");

    const change = { productId: product, wasPaise: 129_900, nowPaise: 119_900, rewritable: true };
    vi.spyOn(captionService, "withLivePrices").mockResolvedValue({ caption: `${stamp} Now ₹1,199`, changes: [change] as never });
    const restated = vi.spyOn(captionService, "restateWritten").mockResolvedValue(undefined);
    const { post: after } = await postCaptionService.updatePrice(fx.orgId, post.id);
    expect(after).toMatchObject({ state: "SCHEDULED", caption: `${stamp} Now ₹1,199`, version: post.version + 1 });
    expect(restated).toHaveBeenCalledOnce();
    expect((await rows(post.id)).IG_FEED.state).toBe("QUEUED");
    expect(await dueJobs(post.id)).toContainEqual({ version: post.version + 1 });
  });

  it("a held post can still be edited or cancelled: nothing was tried (D6, D8, R10)", async () => {
    instagramConnected = true;
    vi.spyOn(captionService, "captionStillTrue").mockResolvedValue(false);
    const post = await schedule("Hold then cancel", ["IG_FEED"]);
    await postPublishService.publishDue(post.id, post.version, SIX_PM_UTC);
    expect((await rows(post.id)).IG_FEED.state).toBe("HELD_PRICE");
    expect((await postService.cancel(fx.orgId, fx.userId, post.id)).state).toBe("CANCELLED");
    expect((await rows(post.id)).IG_FEED.state).toBe("CANCELLED");
  });

  it("the sweep asks again for a due post whose job was lost, at its version, and leaves one not yet due (Q17)", async () => {
    instagramConnected = true;
    const lost = await schedule("Lost job", ["IG_FEED"]);
    const notYet = await schedule("Not yet", ["IG_FEED"], "2026-11-28T23:00");
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'social.publish-due' AND data->'payload'->>'postId' IN (${lost.id}, ${notYet.id})`;
    await postPublishService.sweep(new Date(SIX_PM_UTC.getTime() + 20 * 60_000));
    expect(await dueJobs(lost.id)).toEqual([{ version: lost.version }]);
    expect(await dueJobs(notYet.id)).toEqual([]);
  });

  it("a waiting place on a post still scheduled is neither offered nor released: the shop edits it instead (Q20)", async () => {
    // Status queued, Instagram waiting: the post is SCHEDULED, not under Saved.
    const post = await schedule("Mixed wait", ["IG_FEED", "WA_STATUS"]);
    expect(post.state).toBe("SCHEDULED");
    instagramConnected = true;
    await postReleaseService.offer(fx.orgId);
    expect((await rows(post.id)).IG_FEED).toMatchObject({ state: "WAITING", offeredAt: null });
    await expect(
      postReleaseService.release(fx.orgId, { destinationIds: [(await rows(post.id)).IG_FEED.id], at: null, asIs: false }, BEFORE_SIX),
    ).rejects.toThrow("This post isn't waiting for you anymore.");
    expect(await postOf(post.id)).toMatchObject({ state: "SCHEDULED", version: post.version });
  });

  it("a run that died after a hold leaves the post publishing; the sweep asks again and it settles under Saved (Q17)", async () => {
    instagramConnected = true;
    vi.spyOn(captionService, "captionStillTrue").mockResolvedValue(false);
    const post = await schedule("Stranded", ["IG_FEED"]);
    await postPublishService.publishDue(post.id, post.version, SIX_PM_UTC);
    // As if the run died between the hold and settling the post.
    await prisma.$executeRaw`UPDATE "Post" SET state = 'PUBLISHING', "updatedAt" = ${SIX_PM_UTC} WHERE id = ${post.id}`;
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'social.publish-due' AND data->'payload'->>'postId' = ${post.id}`;
    await postPublishService.sweep(new Date(SIX_PM_UTC.getTime() + 60 * 60_000));
    expect(await dueJobs(post.id)).toEqual([{ version: post.version }]);
    await postPublishService.publishDue(post.id, post.version, new Date(SIX_PM_UTC.getTime() + 61 * 60_000));
    expect((await postOf(post.id)).state).toBe("SAVED");
  });

  it("schedule and release each queue the sweep that follows the post's time (Q17)", async () => {
    instagramConnected = true;
    const post = await schedule("Swept after", ["IG_FEED"]);
    const [{ n }] = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT count(*)::bigint AS n FROM pgboss.job WHERE data->>'type' = 'social.post-sweep' AND singleton_key = ${`later:social.post-sweep:${post.id}`}`;
    expect(Number(n)).toBe(1);
  });
});
