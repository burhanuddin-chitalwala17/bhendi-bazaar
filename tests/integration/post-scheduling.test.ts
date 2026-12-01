/**
 * Scheduling and publishing against a real schema (social-selling/post-composer unit 2; D2, D3, D4, D9;
 * spec R3, R7, R8, R10, R11): schedule plans each destination through its plug and enqueues the due job
 * with the version; the job claims each destination once; an edit or a cancel leaves the old job a no-op.
 * The plugs are fakes registered here: the platform halves are instagram-publishing and the Status kit.
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import type { DestinationToPublish, PublishOutcome } from "@server/social/destinations";

type Kind = "IG_FEED" | "IG_STORY" | "WA_STATUS";

describe.skipIf(!isDisposableDb)("post scheduling (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let postService: typeof import("@server/social/post.service").postService;
  let postPublishService: typeof import("@server/social/post-publish.service").postPublishService;
  let postsRead: typeof import("@server/social/posts.read").postsRead;
  let fx: Awaited<ReturnType<typeof ensureFixtures>>;
  const stamp = `sched-${Date.now().toString(36)}`;
  const assets: string[] = [];
  let pictures: string[];
  let video: string;
  let product: string;

  // What the fake plugs do and saw.
  let instagramConnected = true;
  let feedAnswer: (d: DestinationToPublish) => Promise<PublishOutcome>;
  const published: DestinationToPublish[] = [];

  async function asset(kind: "IMAGE" | "VIDEO") {
    const row = await prisma.mediaAsset.create({
      data: { orgId: fx.orgId, kind, ref: `https://media.test/${stamp}/${assets.length}`, source: "UPLOAD", state: "READY" },
      select: { id: true },
    });
    assets.push(row.id);
    return row.id;
  }

  const SIX_PM = "2026-11-28T18:00";
  const BEFORE_SIX = new Date("2026-11-28T10:00:00.000Z");
  // The due job's clock at the post's time: run later than 6 hours, it would hold the post instead (D8).
  const AT_SIX = new Date("2026-11-28T12:30:00.000Z");

  async function draftOf(caption: string, destinations: Kind[], mediaIds = pictures) {
    const post = await postService.createDraft(fx.orgId, fx.userId, { caption: `${stamp} ${caption}`, mediaIds, productIds: [product], destinations });
    return post;
  }

  const scheduleInput = (post: { version: number; caption: string; mediaIds: string[]; productIds: string[]; destinations: Kind[] }, at: string | null = SIX_PM) => ({
    version: post.version,
    caption: post.caption,
    mediaIds: post.mediaIds,
    productIds: post.productIds,
    destinations: post.destinations,
    at,
  });

  const destinations = async (postId: string) =>
    Object.fromEntries(
      (await prisma.postDestination.findMany({ where: { postId }, select: { kind: true, state: true, permalink: true, errorText: true, attempts: true } })).map((d) => [d.kind, d]),
    );

  // Read as UTC text: Prisma misreads a raw timestamptz under a session zone that is not UTC.
  const dueJobs = async (postId: string) =>
    await prisma.$queryRaw<Array<{ version: number; at: string }>>`
      SELECT (data->'payload'->>'version')::int AS version, to_char(start_after AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"') AS at FROM pgboss.job
      WHERE data->>'type' = 'social.publish-due' AND data->'payload'->>'postId' = ${postId} ORDER BY created_on`;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ postService } = await import("@server/social/post.service"));
    ({ postPublishService } = await import("@server/social/post-publish.service"));
    ({ postsRead } = await import("@server/social/posts.read"));
    const { registerDestinationPlug, resetDestinationPlugs } = await import("@server/social/destinations");
    fx = await ensureFixtures();
    pictures = [await asset("IMAGE"), await asset("IMAGE")];
    video = await asset("VIDEO");
    const row = await prisma.product.create({
      data: { slug: stamp, name: `${stamp} piece`, description: "Created by tests/integration/post-scheduling.test.ts", price: 10_000, categoryId: fx.categoryId, orgId: fx.orgId, thumbnail: "/brand/bhendi-bazaar.png" },
      select: { id: true },
    });
    product = row.id;

    resetDestinationPlugs();
    registerDestinationPlug({
      kind: "IG_FEED",
      accepts: (shape) => shape !== "MIXED",
      fieldsSchema: z.object({ locationId: z.string().optional() }).strict(),
      connectionNeeded: async () => !instagramConnected,
      publish: async (d) => {
        published.push(d);
        return await feedAnswer(d);
      },
    });
    registerDestinationPlug({
      kind: "WA_STATUS",
      accepts: () => true,
      fieldsSchema: z.object({}),
      connectionNeeded: async () => false,
      publish: async (d) => {
        published.push(d);
        return { result: "ready" };
      },
    });
  });

  beforeEach(() => {
    instagramConnected = true;
    published.length = 0;
    feedAnswer = async (d) => ({ result: "published", platformId: `ig-${d.id}`, permalink: `https://instagram.test/p/${d.id}` });
  });

  afterAll(async () => {
    if (!prisma) return;
    const { resetDestinationPlugs } = await import("@server/social/destinations");
    resetDestinationPlugs();
    const ids = (await prisma.post.findMany({ where: { caption: { startsWith: stamp } }, select: { id: true } })).map((p) => p.id);
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'social.publish-due' AND data->'payload'->>'postId' = ANY(${ids})`;
    // A Ready Status tells the shop (whatsapp-status-kit D1): its event and deliveries go with the posts.
    const keys = (await prisma.postDestination.findMany({ where: { postId: { in: ids } }, select: { id: true } })).map((d) => `post-due:${d.id}`);
    await prisma.$executeRaw`DELETE FROM pgboss.job WHERE data->>'type' = 'notify.deliver' AND data->'payload'->>'deliveryId' IN (SELECT id FROM "Delivery" WHERE "eventKey" = ANY(${keys}))`;
    await prisma.delivery.deleteMany({ where: { eventKey: { in: keys } } });
    await prisma.notificationEvent.deleteMany({ where: { eventKey: { in: keys } } });
    await prisma.postDestination.deleteMany({ where: { postId: { in: ids } } });
    await prisma.post.deleteMany({ where: { id: { in: ids } } });
    await prisma.product.deleteMany({ where: { id: product } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assets } } });
  });

  it("schedules two pictures with a hashtag and a product to Instagram feed and Status for 6 pm IST: both Scheduled (spec A1)", async () => {
    const post = await draftOf("New arrivals #eid", ["IG_FEED", "WA_STATUS"]);
    const scheduled = await postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX);
    expect(scheduled).toMatchObject({ state: "SCHEDULED", version: 1, scheduledAt: "2026-11-28T12:30:00.000Z" });
    const rows = await destinations(post.id);
    expect(rows.IG_FEED.state).toBe("QUEUED");
    expect(rows.WA_STATUS.state).toBe("QUEUED");
    expect(await dueJobs(post.id)).toEqual([{ version: 1, at: "2026-11-28T12:30Z" }]);

    const page = await postsRead.page(fx.orgId, "scheduled");
    const row = page.rows.find((r) => r.id === post.id);
    expect(row).toMatchObject({ captionLine: `${stamp} New arrivals #eid`, firstMediaId: pictures[0], mediaCount: 2, worst: "QUEUED", failed: 0 });
    expect(row?.destinations.map((d) => d.state)).toEqual(["QUEUED", "QUEUED"]);
  });

  it("at its time publishes the feed post with a link and hands the Status over as Ready (spec A2)", async () => {
    const post = await draftOf("six pm", ["IG_FEED", "WA_STATUS"]);
    await postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX);
    expect(await postPublishService.publishDue(post.id, 1, AT_SIX)).toEqual({ stale: false, settled: 2, held: 0 });
    const rows = await destinations(post.id);
    expect(rows.IG_FEED).toMatchObject({ state: "PUBLISHED", permalink: expect.stringContaining("instagram.test"), attempts: 1 });
    expect(rows.WA_STATUS.state).toBe("READY");
    expect(published.find((d) => d.kind === "IG_FEED")).toMatchObject({ caption: `${stamp} six pm`, mediaIds: pictures, productIds: [product], attempt: 1 });

    const row = (await postsRead.page(fx.orgId, "published")).rows.find((r) => r.id === post.id);
    expect(row).toMatchObject({ state: "DONE", worst: "READY", week: "2026-11-23" });
  });

  it("a failed destination keeps its reason and the other stays Published; the line counts it (spec A3, R8)", async () => {
    const before = (await postsRead.counts(fx.orgId)).failed;
    feedAnswer = async () => ({ result: "failed", code: "IG_REFUSED", text: "Instagram refused this picture's size.", temporary: false });
    const post = await draftOf("refused", ["IG_FEED", "WA_STATUS"]);
    await postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX);
    await postPublishService.publishDue(post.id, 1, AT_SIX);
    const rows = await destinations(post.id);
    expect(rows.IG_FEED).toMatchObject({ state: "FAILED", errorText: "Instagram refused this picture's size.", attempts: 1 });
    expect(rows.WA_STATUS.state).toBe("READY");

    const row = (await postsRead.page(fx.orgId, "failed")).rows.find((r) => r.id === post.id);
    expect(row).toMatchObject({ worst: "FAILED", failed: 1 });
    expect(row?.destinations).toHaveLength(2);
    expect((await postsRead.page(fx.orgId, "published")).rows.some((r) => r.id === post.id)).toBe(false);
    expect((await postsRead.counts(fx.orgId)).failed).toBe(before + 1);
  });

  it("retries a temporary failure three times, then fails it with its reason (spec R8, A-D8)", async () => {
    feedAnswer = async () => ({ result: "failed", code: "IG_BUSY", text: "Instagram didn't answer.", temporary: true });
    const post = await draftOf("busy", ["IG_FEED"]);
    await postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX);
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await expect(postPublishService.publishDue(post.id, 1, AT_SIX)).rejects.toThrow(/try again/);
      expect((await destinations(post.id)).IG_FEED).toMatchObject({ state: "QUEUED", attempts: attempt, errorText: "Instagram didn't answer." });
    }
    await postPublishService.publishDue(post.id, 1, AT_SIX);
    expect((await destinations(post.id)).IG_FEED).toMatchObject({ state: "FAILED", attempts: 4 });
    expect(published).toHaveLength(4);
  });

  it("an edit after scheduling changes what is published and leaves the old job a no-op (spec A4, D3)", async () => {
    const post = await draftOf("before edit", ["IG_FEED"]);
    const first = await postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX);
    const edited = await postService.schedule(fx.orgId, post.id, { ...scheduleInput(first, "2026-11-28T19:00"), caption: `${stamp} after edit` }, BEFORE_SIX);
    expect(edited).toMatchObject({ version: 2, caption: `${stamp} after edit`, scheduledAt: "2026-11-28T13:30:00.000Z" });
    expect((await dueJobs(post.id)).map((j) => j.version)).toEqual([1, 2]);

    expect(await postPublishService.publishDue(post.id, 1, AT_SIX)).toEqual({ stale: true, settled: 0, held: 0 });
    expect(published).toHaveLength(0);
    await postPublishService.publishDue(post.id, 2, AT_SIX);
    expect(published.map((d) => d.caption)).toEqual([`${stamp} after edit`]);
    // Published: an edit from the version it was scheduled at is refused, never re-queued.
    await expect(postService.schedule(fx.orgId, post.id, scheduleInput(edited), BEFORE_SIX)).rejects.toMatchObject({ status: 409 });
  });

  it("cancelling keeps the post as cancelled, by whom, and its job publishes nothing (spec A4, R10)", async () => {
    const post = await draftOf("to cancel", ["IG_FEED", "WA_STATUS"]);
    await postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX);
    expect(await postService.cancel(fx.orgId, fx.userId, post.id)).toMatchObject({ state: "CANCELLED" });
    expect(await postService.cancel(fx.orgId, fx.userId, post.id)).toMatchObject({ state: "CANCELLED" });
    expect(Object.values(await destinations(post.id)).map((d) => d.state)).toEqual(["CANCELLED", "CANCELLED"]);
    expect(await prisma.post.findUnique({ where: { id: post.id }, select: { cancelledById: true } })).toEqual({ cancelledById: fx.userId });
    expect(await postPublishService.publishDue(post.id, 1, AT_SIX)).toEqual({ stale: true, settled: 0, held: 0 });
    expect(published).toHaveLength(0);
    expect((await postsRead.page(fx.orgId, "cancelled")).rows.some((r) => r.id === post.id)).toBe(true);
    const theirs = await draftOf("not theirs", ["IG_FEED"]);
    await postService.schedule(fx.orgId, theirs.id, scheduleInput(theirs), BEFORE_SIX);
    await expect(postService.cancel(fx.otherOrgId, fx.userId, theirs.id)).rejects.toMatchObject({ status: 404 });
    expect((await postService.get(fx.orgId, theirs.id)).state).toBe("SCHEDULED");
    const draft = await draftOf("a draft", ["IG_FEED"]);
    await expect(postService.cancel(fx.orgId, fx.userId, draft.id)).rejects.toMatchObject({ status: 409, message: "This post isn't scheduled, so there's nothing to cancel." });
  });

  it("is locked once publishing starts: neither edited nor cancelled (R10)", async () => {
    let release: () => void = () => {};
    feedAnswer = () => new Promise((resolve) => (release = () => resolve({ result: "published", platformId: "x", permalink: null })));
    const post = await draftOf("locked", ["IG_FEED"]);
    const scheduled = await postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX);
    const running = postPublishService.publishDue(post.id, 1, AT_SIX);
    await expect.poll(() => published.length).toBe(1);
    await expect(postService.schedule(fx.orgId, post.id, scheduleInput(scheduled), BEFORE_SIX)).rejects.toMatchObject({ status: 409 });
    await expect(postService.cancel(fx.orgId, fx.userId, post.id)).rejects.toMatchObject({ status: 409 });
    release();
    await running;

    // The job has taken the post but claimed nothing yet: already locked.
    const { postRepository } = await import("@server/social/post.repository");
    const next = await draftOf("taken", ["IG_FEED"]);
    const taken = await postService.schedule(fx.orgId, next.id, scheduleInput(next), BEFORE_SIX);
    expect(await postRepository.startPublishing(next.id, taken.version)).toBe(true);
    await expect(postService.schedule(fx.orgId, next.id, scheduleInput(taken), BEFORE_SIX)).rejects.toMatchObject({ status: 409 });
  });

  it("two due jobs racing publish each destination once (A-D8 claim)", async () => {
    const post = await draftOf("race", ["IG_FEED", "WA_STATUS"]);
    await postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX);
    // The loser may find a claim still held and ask the queue to look again; it never publishes twice.
    await Promise.allSettled([postPublishService.publishDue(post.id, 1, AT_SIX), postPublishService.publishDue(post.id, 1, AT_SIX)]);
    expect(published.map((d) => d.kind).sort()).toEqual(["IG_FEED", "WA_STATUS"]);
    await postPublishService.publishDue(post.id, 1, AT_SIX);
    expect(published).toHaveLength(2);
  });

  it("a claim left by a run that died is retried later, and taken again once its lease is over (A-D8)", async () => {
    const post = await draftOf("crashed", ["IG_FEED"]);
    await postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX);
    const claimedAt = new Date();
    await prisma.postDestination.updateMany({ where: { postId: post.id }, data: { state: "CLAIMED", claimedAt, attempts: 1 } });
    await prisma.post.update({ where: { id: post.id }, data: { state: "PUBLISHING" } });
    await expect(postPublishService.publishDue(post.id, 1, new Date(claimedAt.getTime() + 60_000))).rejects.toThrow(/try again/);
    expect(published).toHaveLength(0);
    await postPublishService.publishDue(post.id, 1, new Date(claimedAt.getTime() + 16 * 60_000));
    expect((await destinations(post.id)).IG_FEED).toMatchObject({ state: "PUBLISHED", attempts: 2 });
    expect(published.map((d) => d.attempt)).toEqual([2]);
  });

  it("a destination whose platform is not connected waits under Saved, its time kept, and nothing is queued (Q13, D2)", async () => {
    instagramConnected = false;
    const post = await draftOf("waiting", ["IG_FEED"]);
    const saved = await postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX);
    expect(saved).toMatchObject({ state: "SAVED", scheduledAt: "2026-11-28T12:30:00.000Z" });
    expect((await destinations(post.id)).IG_FEED.state).toBe("WAITING");
    expect(await dueJobs(post.id)).toEqual([]);
    expect((await postsRead.page(fx.orgId, "saved")).rows.find((r) => r.id === post.id)).toMatchObject({ worst: "WAITING" });

    // Connected for Status only: Status goes, Instagram waits, and the post lands under Saved after.
    const mixed = await draftOf("half", ["IG_FEED", "WA_STATUS"]);
    expect(await postService.schedule(fx.orgId, mixed.id, scheduleInput(mixed), BEFORE_SIX)).toMatchObject({ state: "SCHEDULED" });
    await postPublishService.publishDue(mixed.id, 1, AT_SIX);
    expect(Object.fromEntries(Object.entries(await destinations(mixed.id)).map(([k, d]) => [k, d.state]))).toEqual({ IG_FEED: "WAITING", WA_STATUS: "READY" });
    const after = await postService.get(fx.orgId, mixed.id);
    expect(after.state).toBe("SAVED");
    // Half of it went: neither edited nor cancelled now (R10).
    await expect(postService.schedule(fx.orgId, mixed.id, scheduleInput(after), BEFORE_SIX)).rejects.toMatchObject({ status: 409 });
    await expect(postService.cancel(fx.orgId, fx.userId, mixed.id)).rejects.toMatchObject({ status: 409 });
  });

  it("a platform lost by its time waits rather than fails, and is not retried (Q13)", async () => {
    feedAnswer = async () => ({ result: "waiting" });
    const post = await draftOf("lost", ["IG_FEED"]);
    await postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX);
    await postPublishService.publishDue(post.id, 1, AT_SIX);
    expect((await destinations(post.id)).IG_FEED.state).toBe("WAITING");
    expect((await postService.get(fx.orgId, post.id)).state).toBe("SAVED");
    expect((await postsRead.page(fx.orgId, "saved")).rows.some((r) => r.id === post.id)).toBe(true);

    // Waiting on one place and failed on another: under Failed only, never counted twice.
    await prisma.postDestination.create({ data: { postId: post.id, kind: "WA_STATUS", state: "FAILED", errorText: "x" } });
    expect((await postsRead.page(fx.orgId, "saved")).rows.some((r) => r.id === post.id)).toBe(false);
    expect((await postsRead.page(fx.orgId, "failed")).rows.some((r) => r.id === post.id)).toBe(true);
  });

  it("refuses what cannot publish, naming the field: no picture, no place, a mix for a feed, a place with no plug, its plug's fields, the time (D3, R2, R7)", async () => {
    const at = (post: Awaited<ReturnType<typeof draftOf>>, over: Record<string, unknown>) =>
      postService.schedule(fx.orgId, post.id, { ...scheduleInput(post), ...over }, BEFORE_SIX);
    const post = await draftOf("refusals", ["IG_FEED"]);
    await expect(at(post, { mediaIds: [] })).rejects.toMatchObject({ field: "mediaIds", message: "Pick at least one picture." });
    await expect(at(post, { destinations: [] })).rejects.toMatchObject({ field: "destinations", message: "Pick where to post." });
    await expect(at(post, { mediaIds: [pictures[0], video] })).rejects.toMatchObject({ field: "mediaIds", message: expect.stringContaining("A carousel takes pictures only") });
    await expect(at(post, { destinations: ["IG_STORY"] })).rejects.toMatchObject({ field: "destinations", message: "Posting here isn't available yet. Pick another place." });
    await expect(at(post, { caption: "#t ".repeat(31) })).rejects.toMatchObject({ field: "caption" });
    await expect(at(post, { at: "2026-11-28T15:00" })).rejects.toMatchObject({ field: "at", message: "Pick a time in the future." });
    await expect(at(post, { at: "2027-02-01T10:00" })).rejects.toMatchObject({ field: "at", message: "You can schedule up to 60 days ahead." });
    await prisma.postDestination.updateMany({ where: { postId: post.id }, data: { fields: { stranger: true } } });
    await expect(at(post, {})).rejects.toMatchObject({ field: "destinations" });
    // A mix still goes to Status alone, which uses the first item (ux.md).
    const status = await draftOf("status mix", ["WA_STATUS"], [pictures[0], video]);
    expect(await postService.schedule(fx.orgId, status.id, { ...scheduleInput(status), at: null }, BEFORE_SIX)).toMatchObject({ state: "SCHEDULED", scheduledAt: BEFORE_SIX.toISOString() });
    expect((await postService.get(fx.orgId, post.id)).state).toBe("DRAFT");
  });

  it("refuses a schedule from a stale version with 409 and another shop's post with 404 (D3)", async () => {
    const post = await draftOf("stale", ["IG_FEED"]);
    await postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX);
    await expect(postService.schedule(fx.orgId, post.id, scheduleInput(post), BEFORE_SIX)).rejects.toMatchObject({
      status: 409,
      message: "This draft was changed on another screen. Showing the latest.",
    });
    await expect(postService.schedule(fx.otherOrgId, post.id, scheduleInput(post), BEFORE_SIX)).rejects.toMatchObject({ status: 404 });
  });

  it("pages a tab by keyset with no row twice (D9)", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 22; i += 1) ids.push((await draftOf(`page ${i}`, ["WA_STATUS"])).id);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof postsRead.page>> = await postsRead.page(fx.orgId, "drafts", cursor);
      seen.push(...page.rows.map((r) => r.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);
    expect(ids.every((id) => seen.includes(id))).toBe(true);
    expect((await postsRead.page(fx.orgId, "drafts", "not-a-cursor")).rows.length).toBeGreaterThan(0);
  });
});
