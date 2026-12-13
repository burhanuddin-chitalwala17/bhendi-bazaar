import { randomUUID } from "node:crypto";
import type { DestinationToPublish, PublishOutcome, PublishProgress } from "@server/social/destinations";
import { POST_PUBLISH_ATTEMPTS_MAX } from "@server/social/post.types";
import { indiaTime, indiaToday, indiaWeekday } from "@server/shared/india-time";
import { MetaError } from "../providers/meta/errors";
import type { GraphContext } from "../providers/meta/graph-client";
import { IG_CONTAINER_STATUS, type IgContainerStatus, type InstagramContent } from "../providers/meta/instagram-content";
import { SOCIAL_ERROR } from "../social/types";
import { buildContainers, IG_DESTINATION, IG_MEDIA_KIND, IG_REFUSAL, withChildren, type IgDestinationKind, type IgMedia, type IgRefusal } from "./containers";
import { instagramFieldsSchema, type InstagramFields } from "./fields";
import type { IgFeedAspect, IgMediaOut } from "./media-out";
import type { IgAccess } from "../providers/meta/instagram-access";
import { IG_PUBLISH_COPY } from "./publish-copy";

/**
 * Publishing one Instagram destination (instagram-publishing D2–D6): the quota read first, the
 * container made at publish and kept, polled until ready, then published once. A retry reuses a kept
 * container and asks its status first, so one Instagram already published is recorded, never repeated.
 */

/** Our codes on a failed destination; the Posts page shows the text beside them. */
export const IG_PUBLISH_ERROR = {
  DAILY_LIMIT: "IG_DAILY_LIMIT",
  VIDEO_REFUSED: "IG_VIDEO_REFUSED",
  PICTURE_REFUSED: "IG_PICTURE_REFUSED",
  CAPTION_REFUSED: "IG_CAPTION_REFUSED",
  HANDLE_REFUSED: "IG_HANDLE_REFUSED",
  DISCONNECTED: "IG_DISCONNECTED",
  TEMPORARY: "IG_TEMPORARY",
  FIELDS: "IG_FIELDS",
  MEDIA_MISSING: "IG_MEDIA_MISSING",
  NO_PLAN: "IG_NO_PLAN",
  BUSY: "IG_BUSY",
} as const;

/** The account's publish lane was lost mid-run: stop before another call, and let the queue retry. */
class LaneLost extends Error {}

/** Containers expire after 24 hours (Meta's content publishing guide). */
export const IG_CONTAINER_LIFE_MS = 24 * 3_600_000;
/** D3: polled every 20 s for at most 5 minutes inside the job. */
export const IG_POLL_EVERY_MS = 20_000;
export const IG_POLL_FOR_MS = 5 * 60_000;
/** Longer than a poll's wait plus a Graph call's ten-second timeout; renewed before every poll. */
const LEASE_SECONDS = 60;
/** The queue's backoff: retry n follows about 5 × 2^(n−1) minutes after try n (post-publish.job). */
const FIRST_RETRY_MINUTES = 5;
/** A post Instagram dates a little before the container we recorded (clocks differ) still counts as ours. */
const CLOCK_SLACK_MS = 2 * 60_000;

export interface InstagramPublisherDeps {
  content: InstagramContent;
  /** The shop's connected account, its id and its opened token; null when not connected. */
  connection(orgId: string): Promise<{ id: string; token: string; accountId: string } | null>;
  /** Our access was refused: the card turns to Needs reconnecting. */
  lostAccess(connectionId: string, now: Date): Promise<void>;
  /** The account's `publish` lane (A-D9); a claim by the same holder renews it. */
  claimLane(connectionId: string, holder: string, seconds: number): Promise<boolean>;
  releaseLane(connectionId: string, holder: string): Promise<void>;
  media(orgId: string, kind: IgDestinationKind, aspect: IgFeedAspect, assetIds: readonly string[]): Promise<IgMediaOut>;
  hasPlan(orgId: string): Promise<boolean>;
  sleep(ms: number): Promise<void>;
  now(): Date;
}

const failed = (code: string, text: string): PublishOutcome => ({ result: "failed", code, text, temporary: false });

/** "Instagram didn't answer. Trying again in 10 min (2 of 3)", or the retries-used line on the last try. */
function temporary(attempt: number): Extract<PublishOutcome, { result: "failed" }> {
  const retries = POST_PUBLISH_ATTEMPTS_MAX - 1;
  const text = attempt < POST_PUBLISH_ATTEMPTS_MAX
    ? IG_PUBLISH_COPY.retrying(FIRST_RETRY_MINUTES * 2 ** (attempt - 1), attempt, retries)
    : IG_PUBLISH_COPY.retriesUsed(retries);
  return { result: "failed", code: IG_PUBLISH_ERROR.TEMPORARY, text, temporary: true };
}

/** "4:00 pm tomorrow", as India reads it. */
export function freesAt(at: Date, now: Date): string {
  const day = indiaToday(at);
  if (day === indiaToday(now)) return `${indiaTime(at)} ${IG_PUBLISH_COPY.today}`;
  if (day === indiaToday(new Date(now.getTime() + 86_400_000))) return `${indiaTime(at)} ${IG_PUBLISH_COPY.tomorrow}`;
  return `${indiaTime(at)} ${indiaWeekday(at)}`;
}

const REFUSAL_COPY: Record<IgRefusal, string> = {
  [IG_REFUSAL.SHAPE]: IG_PUBLISH_COPY.notPostable,
  [IG_REFUSAL.TAGS_ON_REEL]: IG_PUBLISH_COPY.tagsOnReel,
  [IG_REFUSAL.TAG_OFF_PICTURE]: IG_PUBLISH_COPY.tagOffPicture,
  [IG_REFUSAL.TOO_MANY_COLLABORATORS]: IG_PUBLISH_COPY.collaborators,
  [IG_REFUSAL.NOT_ON_STORY]: IG_PUBLISH_COPY.notOnStory,
};

const OUR_WORDS = Object.values(IG_PUBLISH_COPY).filter((v) => typeof v === "string") as string[];

const handleOf = (value: string) => value.trim().replace(/^@/, "");

/**
 * A refusal in ux.md's words (Q13): Meta's sentence is read only to tell which, never shown or logged.
 * A handle we sent that Instagram's sentence names is the one it would not tag; else the caption, else
 * the media.
 */
function refusal(error: MetaError, fields: InstagramFields, media: readonly IgMedia[]): PublishOutcome {
  const reason = (error.reasonText ?? "").toLowerCase();
  const handles = [...fields.userTags.map((t) => t.handle), ...fields.collaborators].map(handleOf);
  const named = handles.find((h) => new RegExp(`(^|[^a-z0-9._@])@?${h.toLowerCase().replace(/[.]/g, "\\.")}($|[^a-z0-9._])`).test(reason));
  if (named) return failed(IG_PUBLISH_ERROR.HANDLE_REFUSED, IG_PUBLISH_COPY.handleRefused(named));
  if (/caption|hashtag/.test(reason)) return failed(IG_PUBLISH_ERROR.CAPTION_REFUSED, IG_PUBLISH_COPY.captionRefused);
  return mediaRefused(media);
}

function mediaRefused(media: readonly IgMedia[]): PublishOutcome {
  return media.some((m) => m.kind === IG_MEDIA_KIND.VIDEO)
    ? failed(IG_PUBLISH_ERROR.VIDEO_REFUSED, IG_PUBLISH_COPY.videoRefused)
    : failed(IG_PUBLISH_ERROR.PICTURE_REFUSED, IG_PUBLISH_COPY.pictureRefused);
}

export function instagramPublisher(deps: InstagramPublisherDeps) {
  async function publishAs(kind: IgDestinationKind, destination: DestinationToPublish, progress: PublishProgress): Promise<PublishOutcome> {
    const { orgId, attempt } = destination;
    const connection = await deps.connection(orgId);
    // Never connected, or lost before its time: it waits for a connection (post-composer Q13).
    if (!connection) return { result: "waiting" };
    if (!(await deps.hasPlan(orgId))) return failed(IG_PUBLISH_ERROR.NO_PLAN, IG_PUBLISH_COPY.noPlan);
    const parsed = instagramFieldsSchema.safeParse(destination.fields ?? {});
    if (!parsed.success) {
      // Zod's own sentences are English for developers; only a message we wrote reaches the shop.
      const ours = parsed.error.issues.map((i) => i.message).find((m) => (OUR_WORDS as readonly string[]).includes(m));
      return failed(IG_PUBLISH_ERROR.FIELDS, ours ?? IG_PUBLISH_COPY.notPostable);
    }
    const fields = parsed.data;

    const access: IgAccess = { token: connection.token, accountId: connection.accountId };
    const connectionId = connection.id;
    const context: GraphContext = { orgId, connectionId: connection.id, lane: "publish" };
    const holder = randomUUID();
    // Another post on this account is publishing: wait for the queue's retry (A-D9).
    if (!(await deps.claimLane(connection.id, holder, LEASE_SECONDS))) return { ...temporary(attempt), code: IG_PUBLISH_ERROR.BUSY };
    /** The lane is renewed before each call that makes or posts; lost, this run stops and the retry carries on. */
    const keepLane = async () => {
      if (!(await deps.claimLane(connectionId, holder, LEASE_SECONDS))) throw new LaneLost();
    };
    let media: IgMedia[] = [];

    /** Waits for a container to leave IN_PROGRESS, renewing the lane; null when 5 minutes were not enough. */
    async function settled(containerId: string, first: IgContainerStatus | null): Promise<IgContainerStatus | null> {
      let status = first ?? (await deps.content.containerStatus(access, containerId, context));
      const until = deps.now().getTime() + IG_POLL_FOR_MS;
      while (status === IG_CONTAINER_STATUS.IN_PROGRESS) {
        if (deps.now().getTime() + IG_POLL_EVERY_MS > until) return null;
        await deps.sleep(IG_POLL_EVERY_MS);
        if (!(await deps.claimLane(connectionId, holder, LEASE_SECONDS))) return null;
        status = await deps.content.containerStatus(access, containerId, context);
      }
      return status;
    }

    /** Instagram says it is published: find the post it made, matched by caption (feed) or time (story). */
    async function alreadyPublished(container: { id: string; at: Date }): Promise<PublishOutcome> {
      const since = container.at.getTime() - CLOCK_SLACK_MS;
      const recent = await deps.content.recent(access, kind === IG_DESTINATION.STORY ? "stories" : "feed", context);
      const mine = recent
        .filter((m) => m.at && m.at.getTime() >= since)
        .filter((m) => kind === IG_DESTINATION.STORY || (m.caption ?? "") === destination.caption)
        .sort((a, b) => (a.at as Date).getTime() - (b.at as Date).getTime())[0];
      // Published but not found among the newest: recorded by its container, without a link (Q14).
      if (!mine) return { result: "published", platformId: container.id, permalink: null };
      return { result: "published", platformId: mine.id, permalink: mine.permalink };
    }

    async function publishContainer(container: { id: string; at: Date }, status: IgContainerStatus | null): Promise<PublishOutcome> {
      const ready = await settled(container.id, status);
      if (ready === null) return temporary(attempt);
      if (ready === IG_CONTAINER_STATUS.PUBLISHED) return await alreadyPublished(container);
      if (ready === IG_CONTAINER_STATUS.ERROR) return mediaRefused(media);
      if (ready === IG_CONTAINER_STATUS.EXPIRED) return temporary(attempt);
      let mediaId: string;
      await keepLane();
      try {
        mediaId = await deps.content.publish(access, container.id, context);
      } catch (error) {
        if (!(error instanceof MetaError) || error.code === SOCIAL_ERROR.AUTH) throw error;
        // Whatever Meta answered, the container's status says whether it posted (D2): never publish blind.
        const after = await deps.content.containerStatus(access, container.id, context).catch(() => null);
        if (after === IG_CONTAINER_STATUS.PUBLISHED) return await alreadyPublished(container);
        throw error;
      }
      const permalink = await deps.content.permalink(access, mediaId, context).catch(() => null);
      return { result: "published", platformId: mediaId, permalink };
    }

    /** D4: the allowance is read before each publish, never assumed; at zero it fails at once with when it frees (Q15). */
    async function quotaSpent(): Promise<PublishOutcome | null> {
      const quota = await deps.content.quota(access, context);
      if (quota.used < quota.total) return null;
      const now = deps.now();
      const windowMs = quota.windowSeconds * 1000;
      const recent = await deps.content.recent(access, "feed", context).catch(() => []);
      const inWindow = recent.map((m) => m.at?.getTime()).filter((t): t is number => t !== undefined && t > now.getTime() - windowMs);
      const frees = new Date((inWindow.length > 0 ? Math.min(...inWindow) : now.getTime()) + windowMs);
      return failed(IG_PUBLISH_ERROR.DAILY_LIMIT, IG_PUBLISH_COPY.dailyLimit(freesAt(frees, now)));
    }

    async function run(): Promise<PublishOutcome> {
      const kept = destination.container;
      if (kept) {
        const status = await deps.content.containerStatus(access, kept.id, context);
        const fresh = deps.now().getTime() - kept.at.getTime() < IG_CONTAINER_LIFE_MS;
        // A published container, however old, is recorded; a live one is published; else a new one is made.
        if (status === IG_CONTAINER_STATUS.PUBLISHED || (fresh && status !== IG_CONTAINER_STATUS.EXPIRED && status !== IG_CONTAINER_STATUS.ERROR)) {
          if (status !== IG_CONTAINER_STATUS.PUBLISHED) {
            const full = await quotaSpent();
            if (full) return full;
          }
          const out = await deps.media(orgId, kind, fields.aspect, destination.mediaIds);
          media = out.ok ? out.media : [];
          return await publishContainer(kept, status);
        }
      }

      const full = await quotaSpent();
      if (full) return full;

      const out = await deps.media(orgId, kind, fields.aspect, destination.mediaIds);
      if (!out.ok) return failed(IG_PUBLISH_ERROR.MEDIA_MISSING, IG_PUBLISH_COPY.mediaMissing);
      media = out.media;
      const built = buildContainers({ kind, caption: destination.caption, media, fields });
      if (!built.ok) return failed(IG_PUBLISH_ERROR.FIELDS, REFUSAL_COPY[built.reason]);

      try {
        const children: string[] = [];
        for (const child of built.children) {
          await keepLane();
          children.push(await deps.content.createContainer(access, child, context));
        }
        await keepLane();
        const parentId = await deps.content.createContainer(access, children.length > 0 ? withChildren(built.parent, children) : built.parent, context);
        const container = { id: parentId, at: deps.now() };
        // Not kept means our claim was taken by a later run: that run publishes, never this one (A-D8).
        if (!(await progress.saveContainer(container.id, container.at))) return temporary(attempt);
        return await publishContainer(container, null);
      } catch (error) {
        if (error instanceof MetaError && error.code === SOCIAL_ERROR.REFUSED) return refusal(error, fields, media);
        throw error;
      }
    }

    try {
      return await run();
    } catch (error) {
      if (error instanceof LaneLost) return temporary(attempt);
      if (!(error instanceof MetaError)) throw error;
      if (error.code === SOCIAL_ERROR.AUTH) {
        // Our access is gone: the card asks to reconnect and the destination waits for it (D6, Q13).
        await deps.lostAccess(connection.id, deps.now());
        return { result: "waiting" };
      }
      if (error.code === SOCIAL_ERROR.PERMISSION) return failed(IG_PUBLISH_ERROR.DISCONNECTED, IG_PUBLISH_COPY.disconnected);
      if (error.code === SOCIAL_ERROR.REFUSED) return refusal(error, fields, media);
      return temporary(attempt);
    } finally {
      await deps.releaseLane(connection.id, holder).catch(() =>
        console.error(JSON.stringify({ scope: "channels.instagram-publish", connectionId: connection.id, error: "lease-release" })),
      );
    }
  }

  return {
    feed: (destination: DestinationToPublish, progress: PublishProgress) => publishAs(IG_DESTINATION.FEED, destination, progress),
    story: (destination: DestinationToPublish, progress: PublishProgress) => publishAs(IG_DESTINATION.STORY, destination, progress),
  };
}

export type InstagramPublisher = ReturnType<typeof instagramPublisher>;
