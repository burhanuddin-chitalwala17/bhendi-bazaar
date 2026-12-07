/**
 * Publishing one Instagram destination (social-selling/instagram-publishing unit 2; TRD D2–D6; spec
 * R1–R3, R5–R7): against a fake Instagram that records every call, so "once" is counted, not trusted.
 */
import { describe, expect, it } from "vitest";
import type { DestinationToPublish } from "@server/social/destinations";
import { MetaError } from "@server/channels/providers/meta/errors";
import { IG_CONTAINER_STATUS, type IgContainerStatus, type InstagramContent } from "@server/channels/providers/meta/instagram-content";
import { freesAt, IG_POLL_EVERY_MS, instagramPublisher, type InstagramPublisherDeps } from "@server/channels/instagram/publisher";
import type { IgMedia } from "@server/channels/instagram/containers";
import { SOCIAL_ERROR } from "@server/channels/social/types";

const NOW = new Date("2026-11-30T06:00:00.000Z"); // 11:30 am IST

interface FakeIg {
  calls: string[];
  created: Array<Record<string, string>>;
  published: string[];
  statuses: Map<string, IgContainerStatus[]>;
  quota: { used: number; total: number };
  recentFeed: Array<{ id: string; caption: string | null; at: Date | null; permalink: string | null }>;
  createError: MetaError | null;
  publishError: MetaError | null;
}

function fake(): FakeIg {
  return { calls: [], created: [], published: [], statuses: new Map(), quota: { used: 3, total: 100 }, recentFeed: [], createError: null, publishError: null };
}

function contentOf(ig: FakeIg): InstagramContent {
  let n = 0;
  return {
    async createContainer(_access, params) {
      ig.calls.push("create");
      if (ig.createError) throw ig.createError;
      ig.created.push(params);
      return `c${++n}`;
    },
    async containerStatus(_access, id) {
      ig.calls.push(`status:${id}`);
      const queue = ig.statuses.get(id) ?? [];
      return queue.length > 1 ? (queue.shift() as IgContainerStatus) : (queue[0] ?? IG_CONTAINER_STATUS.FINISHED);
    },
    async publish(_access, id) {
      ig.calls.push(`publish:${id}`);
      if (ig.publishError) {
        const error = ig.publishError;
        ig.publishError = null;
        // A lost answer after Instagram did post: the container now reads as published.
        if (error.code === SOCIAL_ERROR.UNCERTAIN) ig.statuses.set(id, [IG_CONTAINER_STATUS.PUBLISHED]);
        throw error;
      }
      ig.published.push(id);
      ig.statuses.set(id, [IG_CONTAINER_STATUS.PUBLISHED]);
      ig.recentFeed.unshift({ id: `m-${id}`, caption: "New arrivals #eid", at: NOW, permalink: `https://www.instagram.com/p/m-${id}/` });
      return `m-${id}`;
    },
    async quota() {
      ig.calls.push("quota");
      return { ...ig.quota, windowSeconds: 86_400 };
    },
    async recent() {
      ig.calls.push("recent");
      return ig.recentFeed;
    },
    async permalink(_access, mediaId) {
      return `https://www.instagram.com/p/${mediaId}/`;
    },
  };
}

const PICTURES: IgMedia[] = [
  { kind: "IMAGE", url: "https://media.test/a.jpg" },
  { kind: "IMAGE", url: "https://media.test/b.jpg" },
];

function setup(media: IgMedia[] = PICTURES, overrides: Partial<InstagramPublisherDeps> = {}) {
  const ig = fake();
  const saved: Array<{ id: string; at: Date }> = [];
  const lost: string[] = [];
  const asked: Array<{ kind: string; aspect: string }> = [];
  let clock = NOW.getTime();
  const deps: InstagramPublisherDeps = {
    content: contentOf(ig),
    connection: async () => ({ id: "conn-1", token: "tok", accountId: "1784" }),
    lostAccess: async (id) => void lost.push(id),
    claimLane: async () => true,
    releaseLane: async () => undefined,
    media: async (_org, kind, aspect) => {
      asked.push({ kind, aspect });
      return { ok: true, media };
    },
    hasPlan: async () => true,
    sleep: async (ms) => void (clock += ms),
    now: () => new Date(clock),
    ...overrides,
  };
  const publisher = instagramPublisher(deps);
  let claimKept = true;
  const progress = { saveContainer: async (id: string, at: Date) => (saved.push({ id, at }), claimKept) };
  const loseClaim = () => void (claimKept = false);
  return { ig, saved, lost, asked, publisher, progress, loseClaim };
}

const destination = (over: Partial<DestinationToPublish> = {}): DestinationToPublish => ({
  id: "d1",
  postId: "p1",
  orgId: "org-1",
  kind: "IG_FEED",
  caption: "New arrivals #eid",
  mediaIds: ["a", "b"],
  productIds: [],
  fields: { userTags: [{ image: 0, handle: "@friend", x: 0.5, y: 0.4 }], collaborators: ["partner_shop"] },
  attempt: 1,
  container: null,
  ...over,
});

describe("instagram publisher", () => {
  it("publishes two pictures with a caption, a tagged person and a collaborator as one carousel, with its link (spec A1)", async () => {
    const { ig, saved, publisher, progress } = setup();
    const outcome = await publisher.feed(destination(), progress);
    expect(outcome).toEqual({ result: "published", platformId: "m-c3", permalink: "https://www.instagram.com/p/m-c3/" });
    expect(ig.created).toHaveLength(3);
    expect(ig.created[0]).toMatchObject({ is_carousel_item: "true", user_tags: JSON.stringify([{ username: "friend", x: 0.5, y: 0.4 }]) });
    expect(ig.created[2]).toMatchObject({ media_type: "CAROUSEL", caption: "New arrivals #eid", collaborators: JSON.stringify(["partner_shop"]), children: "c1,c2" });
    expect(ig.published).toEqual(["c3"]);
    expect(saved).toEqual([{ id: "c3", at: NOW }]);
    // The allowance is read before anything is made (D4).
    expect(ig.calls[0]).toBe("quota");
  });

  it("publishes a story as one 9:16 story container with no caption (spec A2)", async () => {
    const { ig, asked, publisher, progress } = setup([{ kind: "IMAGE", url: "https://media.test/story.jpg" }]);
    const outcome = await publisher.story(destination({ kind: "IG_STORY", mediaIds: ["a"], fields: {} }), progress);
    expect(outcome.result).toBe("published");
    expect(asked).toEqual([{ kind: "IG_STORY", aspect: "SQUARE" }]);
    expect(ig.created).toEqual([{ media_type: "STORIES", image_url: "https://media.test/story.jpg" }]);
  });

  it("a video Instagram refuses fails at once in our words and nothing is posted (spec A3)", async () => {
    const { ig, publisher, progress } = setup([{ kind: "VIDEO", url: "https://media.test/v.mp4" }]);
    ig.statuses.set("c1", [IG_CONTAINER_STATUS.IN_PROGRESS, IG_CONTAINER_STATUS.ERROR]);
    const outcome = await publisher.feed(destination({ mediaIds: ["v"], fields: {} }), progress);
    expect(outcome).toEqual({ result: "failed", code: "IG_VIDEO_REFUSED", text: "Instagram couldn't use this video: it must be 3 to 90 seconds and under 300 MB.", temporary: false });
    expect(ig.published).toEqual([]);
  });

  it("a refusal naming a tagged handle says which handle; Meta's sentence is never the text (spec A3)", async () => {
    const { ig, publisher, progress } = setup();
    ig.createError = new MetaError(SOCIAL_ERROR.REFUSED, "ig.create-container", 100, null, null, "Invalid user tag: friend is not a valid user");
    const outcome = await publisher.feed(destination(), progress);
    expect(outcome).toEqual({ result: "failed", code: "IG_HANDLE_REFUSED", text: "@friend isn't an Instagram account we can tag.", temporary: false });
  });

  it("a refused caption says so in our words (spec A3)", async () => {
    const { ig, publisher, progress } = setup();
    ig.createError = new MetaError(SOCIAL_ERROR.REFUSED, "ig.create-container", 100, null, null, "The caption contains a banned hashtag");
    const outcome = await publisher.feed(destination({ fields: {} }), progress);
    expect(outcome).toMatchObject({ code: "IG_CAPTION_REFUSED", text: "Instagram refused the caption. Remove links and check for banned hashtags.", temporary: false });
  });

  it("a retry after Instagram published reuses the container and records the post, publishing nothing again (spec A4)", async () => {
    const { ig, publisher, progress } = setup();
    ig.statuses.set("c9", [IG_CONTAINER_STATUS.PUBLISHED]);
    ig.recentFeed = [{ id: "m-c9", caption: "New arrivals #eid", at: new Date(NOW.getTime() + 1000), permalink: "https://www.instagram.com/p/m-c9/" }];
    const outcome = await publisher.feed(destination({ attempt: 2, container: { id: "c9", at: NOW } }), progress);
    expect(outcome).toEqual({ result: "published", platformId: "m-c9", permalink: "https://www.instagram.com/p/m-c9/" });
    expect(ig.calls.filter((c) => c === "create" || c.startsWith("publish"))).toEqual([]);
  });

  it("a lost answer from media_publish reads the container: published is recorded, and the retry publishes nothing (spec A4)", async () => {
    const { ig, saved, publisher, progress } = setup();
    ig.publishError = new MetaError(SOCIAL_ERROR.UNCERTAIN, "ig.media-publish");
    ig.recentFeed = [{ id: "m-late", caption: "New arrivals #eid", at: NOW, permalink: "https://www.instagram.com/p/m-late/" }];
    const first = await publisher.feed(destination(), progress);
    expect(first).toEqual({ result: "published", platformId: "m-late", permalink: "https://www.instagram.com/p/m-late/" });
    const again = await publisher.feed(destination({ attempt: 2, container: saved[0] }), progress);
    expect(again.result).toBe("published");
    expect(ig.calls.filter((c) => c.startsWith("publish:"))).toEqual(["publish:c3"]);
  });

  it("a container published more than 24 hours ago is recorded, not made again (spec A4)", async () => {
    const { ig, publisher, progress } = setup();
    const at = new Date(NOW.getTime() - 26 * 3_600_000);
    ig.statuses.set("c8", [IG_CONTAINER_STATUS.PUBLISHED]);
    ig.recentFeed = [
      { id: "m-other", caption: "Another post", at: new Date(at.getTime() + 60_000), permalink: "https://www.instagram.com/p/m-other/" },
      { id: "m-c8", caption: "New arrivals #eid", at: new Date(at.getTime() + 120_000), permalink: "https://www.instagram.com/p/m-c8/" },
    ];
    const outcome = await publisher.feed(destination({ attempt: 2, container: { id: "c8", at } }), progress);
    expect(outcome).toEqual({ result: "published", platformId: "m-c8", permalink: "https://www.instagram.com/p/m-c8/" });
    expect(ig.calls.filter((c) => c === "create" || c.startsWith("publish"))).toEqual([]);
  });

  it("a kept container still unpublished within 24 hours is published, not made again (spec A4)", async () => {
    const { ig, publisher, progress } = setup();
    ig.statuses.set("c7", [IG_CONTAINER_STATUS.FINISHED]);
    const outcome = await publisher.feed(destination({ attempt: 2, container: { id: "c7", at: new Date(NOW.getTime() - 3_600_000) } }), progress);
    expect(outcome.result).toBe("published");
    expect(ig.published).toEqual(["c7"]);
    expect(ig.created).toEqual([]);
  });

  it("a kept container older than 24 hours is replaced by a new one (spec A4)", async () => {
    const { ig, saved, publisher, progress } = setup();
    ig.statuses.set("c7", [IG_CONTAINER_STATUS.FINISHED]);
    const outcome = await publisher.feed(destination({ attempt: 2, container: { id: "c7", at: new Date(NOW.getTime() - 25 * 3_600_000) } }), progress);
    expect(outcome.result).toBe("published");
    expect(ig.published).toEqual(["c3"]);
    expect(saved.map((s) => s.id)).toEqual(["c3"]);
  });

  it("with the daily allowance used it fails at once, not retried, saying when it frees (spec A5)", async () => {
    const { ig, publisher, progress } = setup();
    ig.quota = { used: 100, total: 100 };
    // The oldest post in the window went at 4:00 pm IST yesterday, so the allowance frees at 4:00 pm today.
    ig.recentFeed = [{ id: "old", caption: null, at: new Date("2026-11-29T10:30:00.000Z"), permalink: null }];
    const outcome = await publisher.feed(destination(), progress);
    expect(outcome).toEqual({ result: "failed", code: "IG_DAILY_LIMIT", text: "Instagram's daily limit reached. Try after 4:00 pm today.", temporary: false });
    expect(ig.calls).not.toContain("create");
  });

  it("says tomorrow when the allowance frees after midnight in India (spec A5)", () => {
    expect(freesAt(new Date("2026-12-01T10:30:00.000Z"), NOW)).toBe("4:00 pm tomorrow");
  });

  it("a container still processing after 5 minutes is a temporary failure, polled every 20 s (D3)", async () => {
    const { ig, publisher, progress } = setup([{ kind: "VIDEO", url: "https://media.test/v.mp4" }]);
    ig.statuses.set("c1", [IG_CONTAINER_STATUS.IN_PROGRESS]);
    const outcome = await publisher.feed(destination({ mediaIds: ["v"], fields: {}, attempt: 2 }), progress);
    expect(outcome).toEqual({ result: "failed", code: "IG_TEMPORARY", text: "Instagram didn't answer. Trying again in 10 min (2 of 3).", temporary: true });
    expect(ig.calls.filter((c) => c === "status:c1")).toHaveLength(Math.floor((5 * 60_000) / IG_POLL_EVERY_MS) + 1);
    expect(ig.published).toEqual([]);
  });

  it("Instagram's outage on the last try says the tries are used (spec R6)", async () => {
    const { ig, publisher, progress } = setup();
    ig.createError = new MetaError(SOCIAL_ERROR.UNAVAILABLE, "ig.create-container");
    const outcome = await publisher.feed(destination({ attempt: 4 }), progress);
    expect(outcome).toEqual({ result: "failed", code: "IG_TEMPORARY", text: "Instagram didn't answer after 3 tries.", temporary: true });
  });

  it("with no connection at its time the destination waits (spec R6)", async () => {
    const { ig, publisher, progress } = setup(PICTURES, { connection: async () => null });
    expect(await publisher.feed(destination(), progress)).toEqual({ result: "waiting" });
    expect(ig.calls).toEqual([]);
  });

  it("access refused while publishing turns the card to reconnect and the destination waits (spec R6)", async () => {
    const { ig, lost, publisher, progress } = setup();
    ig.createError = new MetaError(SOCIAL_ERROR.AUTH, "ig.create-container", 190);
    expect(await publisher.feed(destination(), progress)).toEqual({ result: "waiting" });
    expect(lost).toEqual(["conn-1"]);
  });

  it("another run holding the account's publish lane is a temporary failure, not a second publish (A-D9)", async () => {
    const { ig, publisher, progress } = setup(PICTURES, { claimLane: async () => false });
    const outcome = await publisher.feed(destination(), progress);
    expect(outcome).toMatchObject({ result: "failed", code: "IG_BUSY", temporary: true });
    expect(ig.calls).toEqual([]);
  });

  it("a reel with people tags fails with ux.md's sentence before anything is made (spec R4)", async () => {
    const { ig, publisher, progress } = setup([{ kind: "VIDEO", url: "https://media.test/v.mp4" }]);
    const outcome = await publisher.feed(destination({ mediaIds: ["v"], fields: { userTags: [{ image: 0, handle: "x", x: 0.1, y: 0.1 }] } }), progress);
    expect(outcome).toMatchObject({ code: "IG_FIELDS", text: "Instagram doesn't allow people tags on reels.", temporary: false });
    expect(ig.calls).not.toContain("create");
  });
  it("a run whose claim a later run took stops after making its container and publishes nothing (A-D8)", async () => {
    const { ig, publisher, progress, loseClaim } = setup();
    loseClaim();
    const outcome = await publisher.feed(destination(), progress);
    expect(outcome).toMatchObject({ result: "failed", temporary: true });
    expect(ig.published).toEqual([]);
  });

  it("a lane lost before the publish call stops the run without posting (A-D9)", async () => {
    let claims = 0;
    // Taken at the start, renewed for the three containers, then lost just before media_publish.
    const { ig, publisher, progress } = setup(PICTURES, { claimLane: async () => ++claims <= 4 });
    const outcome = await publisher.feed(destination(), progress);
    expect(outcome).toMatchObject({ code: "IG_TEMPORARY", temporary: true });
    expect(ig.created).toHaveLength(3);
    expect(ig.calls.filter((c) => c.startsWith("publish:"))).toEqual([]);
  });

  it("a short handle that only appears inside another word is not named; the caption line is (spec A3)", async () => {
    const { ig, publisher, progress } = setup();
    ig.createError = new MetaError(SOCIAL_ERROR.REFUSED, "ig.create-container", 100, null, null, "The caption contains a banned hashtag");
    const outcome = await publisher.feed(destination({ fields: { collaborators: ["ban", "ned"] } }), progress);
    expect(outcome).toMatchObject({ code: "IG_CAPTION_REFUSED" });
  });

  it("fields Zod refuses show our words, never Zod's (ADR-0067)", async () => {
    const { publisher, progress } = setup();
    const outcome = await publisher.feed(destination({ fields: { aspect: "WIDE" } }), progress);
    expect(outcome).toMatchObject({ code: "IG_FIELDS", text: "This can't be posted to Instagram. Pick an uploaded picture or video." });
    const four = await publisher.feed(destination({ fields: { collaborators: ["a", "b", "c", "d"] } }), progress);
    expect(four).toMatchObject({ code: "IG_FIELDS", text: "Up to 3 collaborators." });
  });

  it("reusing an unpublished container reads the allowance first (spec A5)", async () => {
    const { ig, publisher, progress } = setup();
    ig.statuses.set("c7", [IG_CONTAINER_STATUS.FINISHED]);
    ig.quota = { used: 100, total: 100 };
    const outcome = await publisher.feed(destination({ attempt: 2, container: { id: "c7", at: NOW } }), progress);
    expect(outcome).toMatchObject({ code: "IG_DAILY_LIMIT", temporary: false });
    expect(ig.published).toEqual([]);
  });
});
