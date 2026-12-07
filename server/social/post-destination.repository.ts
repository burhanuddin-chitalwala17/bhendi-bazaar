import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { POST_DESTINATION_STATE, POST_STATE, RELEASABLE_STATES, REPUBLISHABLE_STATES, type PostDestinationKind, type PostDestinationState } from "./post.types";

/** States a destination may be re-planned or cancelled from: nothing has been tried yet (D3). */
const OPEN = [
  POST_DESTINATION_STATE.DRAFT,
  POST_DESTINATION_STATE.QUEUED,
  POST_DESTINATION_STATE.WAITING,
  POST_DESTINATION_STATE.HELD_PRICE,
  POST_DESTINATION_STATE.LATE,
];

/** The one way to reach `PostDestination` (ADR-0003). */

type DestinationDb = Pick<typeof prisma, "postDestination">;

export const postDestinationRepository = {
  /**
   * A draft's picked destinations become exactly `kinds`: an unpicked one goes, a new one is added,
   * a kept one keeps its fields unless `fields` (parsed by its plug) names it. Only draft rows move; a
   * scheduled destination is never touched here.
   */
  async setDraftKinds(
    postId: string,
    kinds: readonly PostDestinationKind[],
    fields: Partial<Record<PostDestinationKind, Prisma.InputJsonValue>> = {},
    db: DestinationDb = prisma,
  ): Promise<void> {
    await db.postDestination.deleteMany({
      where: { postId, state: POST_DESTINATION_STATE.DRAFT, kind: { notIn: [...kinds] } },
    });
    await db.postDestination.createMany({
      data: kinds.map((kind) => ({ postId, kind, state: POST_DESTINATION_STATE.DRAFT })),
      skipDuplicates: true,
    });
    for (const kind of kinds) {
      const value = fields[kind];
      if (value !== undefined) await db.postDestination.updateMany({ where: { postId, kind, state: POST_DESTINATION_STATE.DRAFT }, data: { fields: value } });
    }
  },

  /** Duplicate (Q7): the new draft's destinations, each with the plug fields it was given. */
  async copyAsDraft(postId: string, from: ReadonlyArray<{ kind: PostDestinationKind; fields: Prisma.JsonValue }>, db: DestinationDb = prisma): Promise<void> {
    if (from.length === 0) return;
    await db.postDestination.createMany({
      data: from.map((d) => ({ postId, kind: d.kind, state: POST_DESTINATION_STATE.DRAFT, fields: d.fields ?? {} })),
    });
  },

  /** The shop's post a platform post is, by the id the platform gave it on publishing (comment-automations D4). */
  async postByPlatformId(orgId: string, platformId: string, db: Pick<typeof prisma, "postDestination"> = prisma) {
    const row = await db.postDestination.findFirst({
      where: { platformId, post: { orgId } },
      select: { post: { select: { id: true, productIds: true } } },
    });
    return row?.post ?? null;
  },

  /** The same, with what a comment thread shows of it (inbox-core Q29). */
  async onPlatform(orgId: string, platformId: string, db: Pick<typeof prisma, "postDestination"> = prisma) {
    return await db.postDestination.findFirst({
      where: { platformId, post: { orgId } },
      select: { permalink: true, publishedAt: true, post: { select: { id: true, caption: true, mediaIds: true } } },
    });
  },

  /** The products of a shop's most recently published posts, newest first, each once (product-answers D4). */
  async recentProductIds(orgId: string, posts: number, db: Pick<typeof prisma, "postDestination"> = prisma): Promise<string[]> {
    const rows = await db.postDestination.findMany({
      where: { post: { orgId }, publishedAt: { not: null } },
      orderBy: { publishedAt: "desc" },
      take: posts,
      select: { post: { select: { productIds: true } } },
    });
    return [...new Set(rows.flatMap((r) => r.post.productIds))];
  },

  async statesOf(postId: string, db: DestinationDb = prisma): Promise<PostDestinationState[]> {
    const rows = await db.postDestination.findMany({ where: { postId }, select: { state: true } });
    return rows.map((r) => r.state as PostDestinationState);
  },

  /**
   * Schedule (D3): the post's destinations become exactly `plan`, each QUEUED or WAITING. Only rows not yet
   * tried move; the caller has checked there are no others. A kept destination keeps its plug fields.
   */
  async plan(
    postId: string,
    plan: ReadonlyArray<{ kind: PostDestinationKind; state: PostDestinationState; fields?: Prisma.InputJsonValue }>,
    db: DestinationDb = prisma,
  ): Promise<void> {
    const kinds = plan.map((p) => p.kind);
    await db.postDestination.deleteMany({ where: { postId, state: { in: OPEN }, kind: { notIn: kinds } } });
    await db.postDestination.createMany({
      data: plan.map(({ kind }) => ({ postId, kind, state: POST_DESTINATION_STATE.DRAFT })),
      skipDuplicates: true,
    });
    for (const { kind, state, fields } of plan) {
      // Planned afresh: an offer belonged to the wait it ended (D5).
      await db.postDestination.updateMany({ where: { postId, kind, state: { in: OPEN } }, data: { state, offeredAt: null, ...(fields !== undefined ? { fields } : {}) } });
    }
  },

  /**
   * The price hold and the late hold (D6, D8): the post's QUEUED destinations, but for `exceptKinds`, move
   * to `to` before any is claimed, so nothing of them is published until the shop chooses.
   */
  async holdQueued(
    postId: string,
    to: typeof POST_DESTINATION_STATE.HELD_PRICE | typeof POST_DESTINATION_STATE.LATE,
    exceptKinds: readonly PostDestinationKind[] = [],
    db: DestinationDb = prisma,
  ): Promise<number> {
    const { count } = await db.postDestination.updateMany({
      where: { postId, state: POST_DESTINATION_STATE.QUEUED, kind: { notIn: [...exceptKinds] } },
      data: { state: to },
    });
    return count;
  },

  /** Which places the shop's not-yet-offered waiting destinations are for (D5). */
  async waitingKinds(orgId: string, db: DestinationDb = prisma): Promise<PostDestinationKind[]> {
    const rows = await db.postDestination.findMany({
      where: { state: POST_DESTINATION_STATE.WAITING, offeredAt: null, post: { orgId, state: POST_STATE.SAVED } },
      distinct: ["kind"],
      select: { kind: true },
    });
    return rows.map((r) => r.kind as PostDestinationKind);
  },

  /** `connection ready` (D5): the shop's waiting destinations for these places are offered; conditional, so a replay offers none twice. */
  async offerWaiting(orgId: string, kinds: readonly PostDestinationKind[], now: Date, db: DestinationDb = prisma): Promise<number> {
    if (kinds.length === 0) return 0;
    const { count } = await db.postDestination.updateMany({
      // Only a post under Saved is the shop's to release; one still scheduled is edited instead (Q20).
      where: { kind: { in: [...kinds] }, state: POST_DESTINATION_STATE.WAITING, offeredAt: null, post: { orgId, state: POST_STATE.SAVED } },
      data: { offeredAt: now },
    });
    return count;
  },

  /**
   * The shop's destinations among `ids` it may release, with their post's version; another shop's are never found.
   * A failed one is released from a post that is done or saved (Publish now, Q22); the rest only from Saved.
   */
  async releasable(orgId: string, ids: readonly string[], db: DestinationDb = prisma) {
    return await db.postDestination.findMany({
      where: {
        id: { in: [...ids] },
        OR: [
          { state: { in: [...RELEASABLE_STATES] }, post: { orgId, state: POST_STATE.SAVED } },
          { state: { in: [...REPUBLISHABLE_STATES] }, post: { orgId, state: { in: [POST_STATE.SAVED, POST_STATE.DONE] } } },
        ],
      },
      select: { id: true, postId: true, kind: true, state: true, post: { select: { version: true } } },
    });
  },

  /** A post's destinations held for a price, for Update price (D6); none for another shop's post. */
  async heldForPrice(orgId: string, postId: string, db: DestinationDb = prisma): Promise<string[]> {
    const rows = await db.postDestination.findMany({ where: { postId, state: POST_DESTINATION_STATE.HELD_PRICE, post: { orgId } }, select: { id: true } });
    return rows.map((r) => r.id);
  },

  /** The release itself, inside the post's (D5): back to QUEUED, its offer and any hold reason gone. */
  async release(postId: string, ids: readonly string[], db: DestinationDb = prisma): Promise<number> {
    const { count } = await db.postDestination.updateMany({
      where: { postId, id: { in: [...ids] }, state: { in: [...RELEASABLE_STATES, ...REPUBLISHABLE_STATES] } },
      data: { state: POST_DESTINATION_STATE.QUEUED, offeredAt: null, errorCode: null, errorText: null },
    });
    return count;
  },

  /** The Saved tab's, the card's and Home's "N posts waiting" (D5): per place, waiting and offered. */
  async waitingSummary(orgId: string, db: DestinationDb = prisma): Promise<Array<{ kind: PostDestinationKind; posts: number; offered: number }>> {
    const where = { state: POST_DESTINATION_STATE.WAITING, post: { orgId } };
    const [all, offered] = await Promise.all([
      db.postDestination.groupBy({ by: ["kind"], where, _count: { _all: true } }),
      db.postDestination.groupBy({ by: ["kind"], where: { ...where, offeredAt: { not: null } }, _count: { _all: true } }),
    ]);
    const offeredBy = new Map(offered.map((r) => [r.kind, r._count._all]));
    return all.map((r) => ({ kind: r.kind as PostDestinationKind, posts: r._count._all, offered: offeredBy.get(r.kind) ?? 0 }));
  },

  /** Which of these posts still has a destination held for the shop (the bell's "A post is held"). */
  async heldPosts(postIds: readonly string[], db: DestinationDb = prisma): Promise<Set<string>> {
    const rows = await db.postDestination.findMany({
      where: { postId: { in: [...postIds] }, state: { in: [POST_DESTINATION_STATE.HELD_PRICE, POST_DESTINATION_STATE.LATE] } },
      select: { postId: true },
    });
    return new Set(rows.map((r) => r.postId));
  },

  async cancelOpen(postId: string, db: DestinationDb = prisma): Promise<void> {
    await db.postDestination.updateMany({ where: { postId, state: { in: OPEN } }, data: { state: POST_DESTINATION_STATE.CANCELLED } });
  },

  /**
   * The claim of A-D8 in one statement, so of two jobs exactly one publishes it: a QUEUED row, or one
   * CLAIMED before `staleBefore` by a run that died before answering.
   */
  async claim(id: string, now: Date, staleBefore: Date, db: DestinationDb = prisma): Promise<boolean> {
    const { count } = await db.postDestination.updateMany({
      where: {
        id,
        OR: [{ state: POST_DESTINATION_STATE.QUEUED }, { state: POST_DESTINATION_STATE.CLAIMED, claimedAt: { lt: staleBefore } }],
      },
      data: { state: POST_DESTINATION_STATE.CLAIMED, claimedAt: now, attempts: { increment: 1 } },
    });
    return count === 1;
  },

  /**
   * The container a plug made (instagram-publishing D2), kept only over the claim taken at `claimedAt`: a run
   * whose claim a later run took over records nothing, and learns it must not publish.
   */
  async recordContainer(id: string, claimedAt: Date, containerId: string, at: Date, db: DestinationDb = prisma): Promise<boolean> {
    const { count } = await db.postDestination.updateMany({
      where: { id, state: POST_DESTINATION_STATE.CLAIMED, claimedAt },
      data: { containerId, containerAt: at },
    });
    return count === 1;
  },

  /** The plug's answer, written only over our own claim; false when the claim was no longer ours. */
  async settle(
    id: string,
    result: {
      state: PostDestinationState;
      platformId?: string | null;
      permalink?: string | null;
      errorCode?: string | null;
      errorText?: string | null;
      publishedAt?: Date | null;
      offeredAt?: Date | null;
    },
    db: DestinationDb = prisma,
  ): Promise<boolean> {
    const { count } = await db.postDestination.updateMany({ where: { id, state: POST_DESTINATION_STATE.CLAIMED }, data: result });
    return count === 1;
  },

  /**
   * The shop's word on a Status (whatsapp-status-kit D4): only a READY one of the shop's own posts moves, in
   * one statement, so a second tap or another shop's id changes nothing.
   */
  async markByHand(
    orgId: string,
    postId: string,
    kind: PostDestinationKind,
    to: typeof POST_DESTINATION_STATE.PUBLISHED | typeof POST_DESTINATION_STATE.SKIPPED,
    userId: string,
    now: Date,
  ): Promise<boolean> {
    const { count } = await prisma.postDestination.updateMany({
      where: { postId, kind, state: POST_DESTINATION_STATE.READY, post: { orgId } },
      data: { state: to, markedById: userId, publishedAt: to === POST_DESTINATION_STATE.PUBLISHED ? now : null },
    });
    return count === 1;
  },

  /** A Status as the shop's own post holds it, for the handoff and its commands; null when not the shop's. */
  async findStatus(orgId: string, postId: string, kind: PostDestinationKind) {
    return await prisma.postDestination.findFirst({
      where: { postId, kind, post: { orgId } },
      select: { id: true, state: true, markedById: true, publishedAt: true, post: { select: { scheduledAt: true } } },
    });
  },

  /** The shop's posts whose Status is still Ready, earliest due first (the handoff's stepper). */
  async readyStatusQueue(orgId: string, kind: PostDestinationKind): Promise<string[]> {
    const rows = await prisma.postDestination.findMany({
      where: { kind, state: POST_DESTINATION_STATE.READY, post: { orgId } },
      orderBy: [{ post: { scheduledAt: "asc" } }, { postId: "asc" }],
      select: { postId: true },
    });
    return rows.map((r) => r.postId);
  },

  /** Which of these posts still has a Status waiting for the shop (the Needs you bell, notifications-core Q10). */
  async readyStatusPosts(postIds: readonly string[], kind: PostDestinationKind): Promise<Set<string>> {
    const rows = await prisma.postDestination.findMany({
      where: { postId: { in: [...postIds] }, kind, state: POST_DESTINATION_STATE.READY },
      select: { postId: true },
    });
    return new Set(rows.map((r) => r.postId));
  },
};
