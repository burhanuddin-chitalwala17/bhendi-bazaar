import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { POST_DESTINATION_STATE, POST_STATE, POST_TAB, type PostState, type PostTab } from "./post.types";

/** The one way to reach `Post` (ADR-0003). Every read and write is scoped by the shop. */

type PostDb = Pick<typeof prisma, "post">;

export interface PostContent {
  caption: string;
  mediaIds: string[];
  productIds: string[];
}

const ROW = {
  id: true,
  version: true,
  state: true,
  caption: true,
  mediaIds: true,
  productIds: true,
  scheduledAt: true,
  updatedAt: true,
  destinations: { select: { kind: true, fields: true }, orderBy: { createdAt: "asc" } },
} as const satisfies Prisma.PostSelect;

export type PostRow = Prisma.PostGetPayload<{ select: typeof ROW }>;

/** A post may be scheduled again (edited) or cancelled only before its publish starts (D3, R10). */
const OPEN_STATES = [POST_STATE.DRAFT, POST_STATE.SCHEDULED, POST_STATE.SAVED];
const CANCELLABLE_STATES = [POST_STATE.SCHEDULED, POST_STATE.SAVED];

const PUBLISH_ROW = {
  id: true,
  orgId: true,
  version: true,
  state: true,
  scheduledAt: true,
  priceAcceptedVersion: true,
  caption: true,
  mediaIds: true,
  productIds: true,
  destinations: { select: { id: true, kind: true, state: true, fields: true, attempts: true, containerId: true, containerAt: true }, orderBy: { createdAt: "asc" } },
} as const satisfies Prisma.PostSelect;
export type PostPublishRow = Prisma.PostGetPayload<{ select: typeof PUBLISH_ROW }>;

const LIST_ROW = {
  id: true,
  state: true,
  caption: true,
  mediaIds: true,
  scheduledAt: true,
  updatedAt: true,
  destinations: {
    select: { id: true, kind: true, state: true, permalink: true, errorCode: true, errorText: true, attempts: true, publishedAt: true, fields: true },
    orderBy: { createdAt: "asc" },
  },
} as const satisfies Prisma.PostSelect;
export type PostListRow = Prisma.PostGetPayload<{ select: typeof LIST_ROW }>;

/** Which posts each tab holds, what it sorts by and which way (D9; ux.md Posts page). */
const failedDestination = { state: POST_DESTINATION_STATE.FAILED };
const TABS: Record<PostTab, { where: Prisma.PostWhereInput; by: "scheduledAt" | "updatedAt"; dir: "asc" | "desc" }> = {
  // A post with a failure is under Failed only, so no post counts in two tabs.
  [POST_TAB.SAVED]: { where: { state: POST_STATE.SAVED, destinations: { none: failedDestination } }, by: "updatedAt", dir: "desc" },
  [POST_TAB.SCHEDULED]: { where: { state: POST_STATE.SCHEDULED }, by: "scheduledAt", dir: "asc" },
  [POST_TAB.PUBLISHED]: {
    where: { state: { in: [POST_STATE.PUBLISHING, POST_STATE.DONE] }, destinations: { none: failedDestination } },
    by: "scheduledAt",
    dir: "desc",
  },
  [POST_TAB.FAILED]: {
    where: { state: { notIn: [POST_STATE.DRAFT, POST_STATE.CANCELLED] }, destinations: { some: failedDestination } },
    by: "scheduledAt",
    dir: "desc",
  },
  [POST_TAB.DRAFTS]: { where: { state: POST_STATE.DRAFT }, by: "updatedAt", dir: "desc" },
  [POST_TAB.CANCELLED]: { where: { state: POST_STATE.CANCELLED }, by: "updatedAt", dir: "desc" },
};

const DETAIL_ROW = {
  ...ROW,
  cancelledBy: { select: { name: true } },
  destinations: LIST_ROW.destinations,
} as const satisfies Prisma.PostSelect;
export type PostDetailRow = Prisma.PostGetPayload<{ select: typeof DETAIL_ROW }>;

export interface PostListCursor {
  at: Date;
  id: string;
}

export const postRepository = {
  async find(orgId: string, id: string, db: PostDb = prisma): Promise<PostRow | null> {
    return await db.post.findFirst({ where: { id, orgId }, select: ROW });
  },

  async createDraft(orgId: string, createdById: string, content: PostContent, db: PostDb = prisma): Promise<{ id: string }> {
    return await db.post.create({
      data: { orgId, createdById, state: POST_STATE.DRAFT, ...content },
      select: { id: true },
    });
  },

  /**
   * Autosave as a compare-and-set on the version the composer saw (D3): of two saves from one version
   * exactly one lands. False is a stale version, a post no longer a draft, or none; the caller re-reads.
   */
  async saveDraftIfVersion(orgId: string, id: string, version: number, content: PostContent, db: PostDb = prisma): Promise<boolean> {
    const { count } = await db.post.updateMany({
      where: { id, orgId, version, state: POST_STATE.DRAFT },
      data: { ...content, version: { increment: 1 } },
    });
    return count === 1;
  },

  /**
   * Schedule, or schedule again after an edit (D3, Q16): the content, state and time land only at the
   * version the composer saw and only before publishing starts; the version moves, so an older due job ends.
   */
  async scheduleIfVersion(
    orgId: string,
    id: string,
    version: number,
    content: PostContent,
    plan: { state: PostState; scheduledAt: Date },
    db: PostDb = prisma,
  ): Promise<boolean> {
    const { count } = await db.post.updateMany({
      where: { id, orgId, version, state: { in: OPEN_STATES } },
      data: { ...content, state: plan.state, scheduledAt: plan.scheduledAt, version: { increment: 1 } },
    });
    return count === 1;
  },

  /** Cancel (R10): kept as cancelled, never deleted (ADR-0032); the version moves so its due job ends. */
  async cancelIfOpen(orgId: string, id: string, userId: string, db: PostDb = prisma): Promise<boolean> {
    const { count } = await db.post.updateMany({
      where: { id, orgId, state: { in: CANCELLABLE_STATES } },
      data: { state: POST_STATE.CANCELLED, cancelledById: userId, version: { increment: 1 } },
    });
    return count === 1;
  },

  /**
   * The due job's claim on the post (D4, A-D10): only at the version it was enqueued with. From here
   * the post is locked against edits; a retry of the same job finds it PUBLISHING and carries on.
   */
  async startPublishing(id: string, version: number, db: PostDb = prisma): Promise<boolean> {
    const { count } = await db.post.updateMany({
      where: { id, version, state: { in: [POST_STATE.SCHEDULED, POST_STATE.PUBLISHING] } },
      data: { state: POST_STATE.PUBLISHING },
    });
    return count === 1;
  },

  async settlePublishing(id: string, version: number, state: PostState, db: PostDb = prisma): Promise<void> {
    await db.post.updateMany({ where: { id, version, state: POST_STATE.PUBLISHING }, data: { state } });
  },

  /**
   * The late hold (D8): a post still SCHEDULED at the version its job carries goes back to the shop under
   * Saved instead of out, hours late. A second job finds it no longer SCHEDULED and does nothing.
   */
  async holdLate(id: string, version: number, db: PostDb = prisma): Promise<boolean> {
    const { count } = await db.post.updateMany({ where: { id, version, state: POST_STATE.SCHEDULED }, data: { state: POST_STATE.SAVED } });
    return count === 1;
  },

  /**
   * The shop's Post now or a time for a post waiting under Saved (D5, D6, D8): only at the version read and
   * only while Saved, so of two releases one lands; the version moves, so the job enqueued with it is the one
   * that runs. "Publish as is" records the new version, which the price hold then passes (D6).
   */
  async releaseIfVersion(
    orgId: string,
    id: string,
    version: number,
    release: { scheduledAt: Date; priceAccepted: boolean; caption?: string },
    db: PostDb = prisma,
  ): Promise<boolean> {
    const { count } = await db.post.updateMany({
      // A done post too, for a failed place's Publish now (Q22): the destinations read decide which ones move.
      where: { id, orgId, version, state: { in: [POST_STATE.SAVED, POST_STATE.DONE] } },
      data: {
        state: POST_STATE.SCHEDULED,
        scheduledAt: release.scheduledAt,
        version: { increment: 1 },
        priceAcceptedVersion: release.priceAccepted ? version + 1 : null,
        ...(release.caption !== undefined ? { caption: release.caption } : {}),
      },
    });
    return count === 1;
  },

  /**
   * What the sweep asks again for (Q17): a post due before `dueBefore` whose job never started, and one
   * publishing since before `queuedBefore` (past the retries' window) with a destination its run left behind
   * (QUEUED, or a claim older than `claimedBefore`) or with nothing left to claim but never settled.
   */
  async lostDue(dueBefore: Date, queuedBefore: Date, claimedBefore: Date, take: number, db: PostDb = prisma) {
    return await db.post.findMany({
      where: {
        OR: [
          { state: POST_STATE.SCHEDULED, scheduledAt: { lte: dueBefore } },
          // A run started before `queuedBefore` and not settled since: it left a destination behind, or died
          // after a hold and before settling the post, so nothing else would move it on.
          {
            state: POST_STATE.PUBLISHING,
            updatedAt: { lt: queuedBefore },
            destinations: { none: { state: { in: [POST_DESTINATION_STATE.QUEUED, POST_DESTINATION_STATE.CLAIMED] } } },
          },
          {
            state: POST_STATE.PUBLISHING,
            updatedAt: { lt: queuedBefore },
            destinations: {
              some: {
                OR: [
                  { state: POST_DESTINATION_STATE.QUEUED, updatedAt: { lt: queuedBefore } },
                  { state: POST_DESTINATION_STATE.CLAIMED, claimedAt: { lt: claimedBefore } },
                ],
              },
            },
          },
        ],
      },
      orderBy: [{ scheduledAt: "asc" }, { id: "asc" }],
      take,
      select: { id: true, orgId: true, version: true },
    });
  },

  /** The post detail's read: its content, every destination's state, who cancelled it. */
  async findDetail(orgId: string, id: string, db: PostDb = prisma): Promise<PostDetailRow | null> {
    return await db.post.findFirst({ where: { id, orgId }, select: DETAIL_ROW });
  },

  /** Where the shop's last planned post went: the composer's first ticks (ux.md First use). */
  async lastDestinationKinds(orgId: string, db: PostDb = prisma): Promise<string[]> {
    const last = await db.post.findFirst({
      where: { orgId, state: { not: POST_STATE.DRAFT } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { destinations: { select: { kind: true }, orderBy: { createdAt: "asc" } } },
    });
    return last?.destinations.map((d) => d.kind) ?? [];
  },

  async findForPublishing(id: string, db: PostDb = prisma): Promise<PostPublishRow | null> {
    return await db.post.findUnique({ where: { id }, select: PUBLISH_ROW });
  },

  /** One page of a tab by keyset on (sort time, id) (D9). */
  async listTab(orgId: string, tab: PostTab, cursor: PostListCursor | null, take: number, db: PostDb = prisma): Promise<PostListRow[]> {
    const { where, by, dir } = TABS[tab];
    const beyond = dir === "asc" ? "gt" : "lt";
    const after: Prisma.PostWhereInput | undefined = cursor
      ? { OR: [{ [by]: { [beyond]: cursor.at } }, { [by]: cursor.at, id: { [beyond]: cursor.id } }] }
      : undefined;
    return await db.post.findMany({
      where: { orgId, ...where, ...(after ? { AND: [after] } : {}) },
      orderBy: [{ [by]: dir }, { id: dir }],
      take,
      select: LIST_ROW,
    });
  },

  async countTab(orgId: string, tab: PostTab, db: PostDb = prisma): Promise<number> {
    return await db.post.count({ where: { orgId, ...TABS[tab].where } });
  },

  /** Posts with a place that went out since `since` (social-home D1): a post on two places counts once. */
  async countPublishedSince(orgId: string, since: Date, db: PostDb = prisma): Promise<number> {
    return await db.post.count({ where: { orgId, destinations: { some: { publishedAt: { gte: since } } } } });
  },

  async nextScheduledAt(orgId: string, db: PostDb = prisma): Promise<Date | null> {
    const row = await db.post.findFirst({ where: { orgId, state: POST_STATE.SCHEDULED }, orderBy: [{ scheduledAt: "asc" }, { id: "asc" }], select: { scheduledAt: true } });
    return row?.scheduledAt ?? null;
  },

  sortTimeOf(tab: PostTab, row: Pick<PostListRow, "scheduledAt" | "updatedAt">): Date {
    return (TABS[tab].by === "scheduledAt" ? row.scheduledAt : row.updatedAt) ?? row.updatedAt;
  },
};
