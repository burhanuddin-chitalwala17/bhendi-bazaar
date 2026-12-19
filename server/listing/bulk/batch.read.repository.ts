import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { BATCH_STATE, type BatchState } from "./batch.types";

/**
 * Every read of `ListingBatch` and its children that writes nothing (bulk-photo-drop D1, D6). Split from `batch.repository.ts`,
 * the one writer (Invariant 5), which had no room left under its pin: a read has no lock to share with a command.
 */

/** The columns the full read needs; one statement, because the relations are joined. */
const OPEN_READ = {
  photos: { orderBy: { position: "asc" }, select: { clientKey: true, state: true, assetId: true } },
  groups: { orderBy: { position: "asc" } },
} satisfies Prisma.ListingBatchInclude;

export type OpenBatch = Prisma.ListingBatchGetPayload<{ include: typeof OPEN_READ }>;

/** The "open" rule, once: not closed and not finished. The partial unique index holds the same predicate (D1). */
export const OPEN = { closedAt: null, state: { not: BATCH_STATE.FINISHED } } satisfies Prisma.ListingBatchWhereInput;

/** What the make job takes from its claim: the unmade groups in order. */
export interface MakeClaim {
  groupIds: string[];
}

export const batchReadRepository = {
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

  /** The make job's claim: the groups still to make, in order, only while the batch is `MAKING` and open; null ends the job as a no-op. */
  async claimMake(orgId: string, id: string): Promise<MakeClaim | null> {
    const batch = await prisma.listingBatch.findFirst({ where: { id, orgId, closedAt: null, state: BATCH_STATE.MAKING }, select: { id: true } });
    if (!batch) return null;
    const rows = await prisma.listingBatchGroup.findMany({ where: { batchId: id, productId: null }, orderBy: { position: "asc" }, select: { id: true } });
    return { groupIds: rows.map((r) => r.id) };
  },

  /** The group still to make, as it is under the batch's lock: null when it was made, dropped, or the batch moved on. */
  async groupToMake(orgId: string, id: string, groupId: string) {
    const batch = await prisma.listingBatch.findFirst({ where: { id, orgId, closedAt: null, state: BATCH_STATE.MAKING }, select: { id: true } });
    if (!batch) return null;
    return await prisma.listingBatchGroup.findFirst({ where: { id: groupId, batchId: id, productId: null } });
  },

  /** A batch of this shop that is still open, with the products its groups made: what an answer or a sale is checked against (D7, D9). One statement. */
  async membersOf(orgId: string, id: string) {
    const batch = await prisma.listingBatch.findFirst({
      where: { id, orgId, ...OPEN },
      select: { id: true, state: true, groups: { where: { productId: { not: null } }, select: { productId: true } } },
      relationLoadStrategy: "join",
    });
    return batch && { state: batch.state, productIds: batch.groups.flatMap((g) => (g.productId ? [g.productId] : [])) };
  },

  /** A batch of this shop whatever its state: where it is now and at which version (the answer a command ends with). */
  async headOf(orgId: string, id: string): Promise<{ state: BatchState; version: number } | null> {
    return await prisma.listingBatch.findFirst({ where: { id, orgId }, select: { state: true, version: true } });
  },

  /** The batch's answer log, oldest first: what the cards skip and what Undo may name (D7). */
  async answersOf(batchId: string) {
    const rows = await prisma.listingBatchAnswer.findMany({ where: { batchId }, orderBy: { createdAt: "asc" } });
    return rows.map(({ id, kind, factKey, answer, products: touched, undoneAt, createdAt }) => ({ id, kind, factKey, answer, products: touched, undoneAt, createdAt }));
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
