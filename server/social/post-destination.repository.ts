import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { POST_DESTINATION_STATE, type PostDestinationKind, type PostDestinationState } from "./post.types";

/** States a destination may be re-planned or cancelled from: nothing has been tried yet (D3). */
const OPEN = [POST_DESTINATION_STATE.DRAFT, POST_DESTINATION_STATE.QUEUED, POST_DESTINATION_STATE.WAITING];

/** The one way to reach `PostDestination` (ADR-0003). */

type DestinationDb = Pick<typeof prisma, "postDestination">;

export const postDestinationRepository = {
  /**
   * A draft's picked destinations become exactly `kinds`: an unpicked one goes, a new one is added,
   * a kept one keeps its fields. Only draft rows move; a scheduled destination is never touched here.
   */
  async setDraftKinds(postId: string, kinds: readonly PostDestinationKind[], db: DestinationDb = prisma): Promise<void> {
    await db.postDestination.deleteMany({
      where: { postId, state: POST_DESTINATION_STATE.DRAFT, kind: { notIn: [...kinds] } },
    });
    await db.postDestination.createMany({
      data: kinds.map((kind) => ({ postId, kind, state: POST_DESTINATION_STATE.DRAFT })),
      skipDuplicates: true,
    });
  },

  /** Duplicate (Q7): the new draft's destinations, each with the plug fields it was given. */
  async copyAsDraft(postId: string, from: ReadonlyArray<{ kind: PostDestinationKind; fields: Prisma.JsonValue }>, db: DestinationDb = prisma): Promise<void> {
    if (from.length === 0) return;
    await db.postDestination.createMany({
      data: from.map((d) => ({ postId, kind: d.kind, state: POST_DESTINATION_STATE.DRAFT, fields: d.fields ?? {} })),
    });
  },

  async statesOf(postId: string, db: DestinationDb = prisma): Promise<PostDestinationState[]> {
    const rows = await db.postDestination.findMany({ where: { postId }, select: { state: true } });
    return rows.map((r) => r.state as PostDestinationState);
  },

  /**
   * Schedule (D3): the post's destinations become exactly `plan`, each QUEUED or WAITING. Only rows not yet
   * tried move; the caller has checked there are no others. A kept destination keeps its plug fields.
   */
  async plan(postId: string, plan: ReadonlyArray<{ kind: PostDestinationKind; state: PostDestinationState }>, db: DestinationDb = prisma): Promise<void> {
    const kinds = plan.map((p) => p.kind);
    await db.postDestination.deleteMany({ where: { postId, state: { in: OPEN }, kind: { notIn: kinds } } });
    await db.postDestination.createMany({
      data: plan.map(({ kind }) => ({ postId, kind, state: POST_DESTINATION_STATE.DRAFT })),
      skipDuplicates: true,
    });
    for (const { kind, state } of plan) {
      await db.postDestination.updateMany({ where: { postId, kind, state: { in: OPEN } }, data: { state } });
    }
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

  /** The plug's answer, written only over our own claim. */
  async settle(
    id: string,
    result: {
      state: PostDestinationState;
      platformId?: string | null;
      permalink?: string | null;
      errorCode?: string | null;
      errorText?: string | null;
      publishedAt?: Date | null;
    },
    db: DestinationDb = prisma,
  ): Promise<void> {
    await db.postDestination.updateMany({ where: { id, state: POST_DESTINATION_STATE.CLAIMED }, data: result });
  },
};
