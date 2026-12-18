import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { uniqueViolationFields } from "@server/shared/constraint";
import { BATCH_PHOTO_MAX, BATCH_STATE, PHOTO_STATE, canMove, type BatchPhotoInput, type BatchState, type PhotoState } from "./batch.types";

/**
 * The one way to reach `ListingBatch` and its three children (Invariant 5; bulk-photo-drop D1). Every write to the batch
 * or a child bumps `version`, so a device's "has it changed?" is one statement (D6). A command that must see the batch
 * as it is locks its row first (`FOR UPDATE`), so two devices cannot both pass a check and both write.
 */

/** The columns the full read needs; one statement, because the relations are joined. */
const OPEN_READ = {
  photos: { orderBy: { position: "asc" }, select: { clientKey: true, state: true, assetId: true } },
  groups: { orderBy: { position: "asc" } },
} satisfies Prisma.ListingBatchInclude;

export type OpenBatch = Prisma.ListingBatchGetPayload<{ include: typeof OPEN_READ }>;

/** The "open" rule, once: not closed and not finished. The partial unique index holds the same predicate (D1). */
const OPEN = { closedAt: null, state: { not: BATCH_STATE.FINISHED } } satisfies Prisma.ListingBatchWhereInput;

interface Locked {
  id: string;
  state: BatchState;
  closedAt: Date | null;
}

async function lock(tx: Prisma.TransactionClient, orgId: string, id: string): Promise<Locked | null> {
  const rows = await tx.$queryRaw<Locked[]>`SELECT "id", "state"::text AS "state", "closedAt" FROM "ListingBatch" WHERE "id" = ${id} AND "orgId" = ${orgId} FOR UPDATE`;
  return rows[0] ?? null;
}

const isOpen = (batch: Locked) => batch.closedAt === null && batch.state !== BATCH_STATE.FINISHED;

const bump = (activeSeconds?: number) => ({ version: { increment: 1 }, activeSeconds: { increment: activeSeconds ?? 0 } });

export type RegisterResult = { kind: "ok"; total: number } | { kind: "notFound" } | { kind: "notOpen" } | { kind: "tooMany" };
export type ReportResult = { kind: "ok" } | { kind: "notFound" } | { kind: "notOpen" } | { kind: "noPhoto" };
export type CloseResult = { kind: "notFound" } | { kind: "closed"; state: BatchState; changed: boolean } | { kind: "requested" };

export const batchRepository = {
  /** The shop's open batch, whole, in one statement: photos and groups joined. */
  async readOpen(orgId: string): Promise<OpenBatch | null> {
    return await prisma.listingBatch.findFirst({ where: { orgId, ...OPEN }, include: OPEN_READ, relationLoadStrategy: "join" });
  },

  /** The cheap check (D6): which batch is open, at which version. One statement. */
  async openHead(orgId: string): Promise<{ id: string; version: number; state: BatchState } | null> {
    return await prisma.listingBatch.findFirst({ where: { orgId, ...OPEN }, select: { id: true, version: true, state: true } });
  },

  /** B9's light projection: the open batch and which product each group made. */
  async openLine(orgId: string) {
    return await prisma.listingBatch.findFirst({
      where: { orgId, ...OPEN },
      select: { id: true, state: true, startedAt: true, sortFailedReason: true, groups: { select: { productId: true } } },
      relationLoadStrategy: "join",
    });
  },

  /**
   * Opens a batch for the shop. The partial unique index decides a race: the loser's insert fails and it returns the
   * batch that won, so two creates at once make one batch (A11).
   */
  async create(orgId: string): Promise<{ batch: { id: string; state: BatchState; version: number; startedAt: Date }; created: boolean }> {
    const select = { id: true, state: true, version: true, startedAt: true } as const;
    try {
      return { batch: await prisma.listingBatch.create({ data: { orgId }, select }), created: true };
    } catch (error) {
      if (uniqueViolationFields(error) === null) throw error;
      const open = await prisma.listingBatch.findFirst({ where: { orgId, ...OPEN }, select });
      if (!open) throw error;
      return { batch: open, created: false };
    }
  },

  /** Moves a batch along the state machine, only from the state the caller read; false when it had already moved. */
  async move(orgId: string, id: string, from: BatchState, to: BatchState): Promise<boolean> {
    if (!canMove(from, to)) throw new Error(`A batch does not move from ${from} to ${to}`);
    const result = await prisma.listingBatch.updateMany({
      where: { id, orgId, state: from, closedAt: null },
      data: { state: to, version: { increment: 1 } },
    });
    return result.count === 1;
  },

  /** Registers the picked files before any bytes move, so an upload resumes. Known keys are kept, which makes a resume safe. */
  async registerPhotos(orgId: string, id: string, photos: readonly BatchPhotoInput[], activeSeconds?: number): Promise<RegisterResult> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return { kind: "notFound" };
      if (!isOpen(batch) || batch.state !== BATCH_STATE.UPLOADING) return { kind: "notOpen" };
      const known = await tx.listingBatchPhoto.findMany({ where: { batchId: id }, select: { clientKey: true } });
      const have = new Set(known.map((p) => p.clientKey));
      const fresh = [...new Map(photos.map((p) => [p.clientKey, p])).values()].filter((p) => !have.has(p.clientKey));
      const total = known.length + fresh.length;
      if (total > BATCH_PHOTO_MAX) return { kind: "tooMany" };
      await tx.listingBatchPhoto.createMany({
        data: fresh.map((p, i) => ({ batchId: id, clientKey: p.clientKey, contentHash: p.contentHash ?? null, position: known.length + i })),
      });
      await tx.listingBatch.update({ where: { id }, data: { photosPicked: total, ...bump(activeSeconds) } });
      return { kind: "ok", total };
    });
  },

  /** One photo's outcome: uploaded with its asset, failed, or back to waiting for a retry. */
  async reportPhoto(orgId: string, id: string, clientKey: string, state: PhotoState, assetId: string | null, activeSeconds?: number): Promise<ReportResult> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return { kind: "notFound" };
      if (!isOpen(batch) || batch.state !== BATCH_STATE.UPLOADING) return { kind: "notOpen" };
      const moved = await tx.listingBatchPhoto.updateMany({
        where: { batchId: id, clientKey },
        data: { state, assetId: state === PHOTO_STATE.UPLOADED ? assetId : null },
      });
      if (moved.count === 0) return { kind: "noPhoto" };
      await tx.listingBatch.update({ where: { id }, data: bump(activeSeconds) });
      return { kind: "ok" };
    });
  },

  /**
   * D10: a batch that is not being made closes now; one being made records the request and the make job closes it once
   * every group is made. A batch already closed or finished answers success and changes nothing.
   */
  async close(orgId: string, id: string, now: Date, activeSeconds?: number): Promise<CloseResult> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, id);
      if (!batch) return { kind: "notFound" };
      if (!isOpen(batch)) return { kind: "closed", state: batch.state, changed: false };
      if (batch.state === BATCH_STATE.MAKING) {
        await tx.listingBatch.update({ where: { id }, data: { closeRequestedAt: now, ...bump(activeSeconds) } });
        return { kind: "requested" };
      }
      if (!canMove(batch.state, BATCH_STATE.CLOSED)) return { kind: "closed", state: batch.state, changed: false };
      await tx.listingBatch.update({ where: { id }, data: { state: BATCH_STATE.CLOSED, closedAt: now, ...bump(activeSeconds) } });
      return { kind: "closed", state: BATCH_STATE.CLOSED, changed: true };
    });
  },

  /** R14: which batch each of these products came from, in the shop's own batches. */
  async byProducts(orgId: string, productIds: readonly string[]) {
    if (productIds.length === 0) return [];
    return await prisma.listingBatchGroup.findMany({
      where: { productId: { in: [...productIds] }, batch: { orgId } },
      select: { productId: true, batch: { select: { id: true, startedAt: true, closedAt: true, state: true } } },
    });
  },
};
