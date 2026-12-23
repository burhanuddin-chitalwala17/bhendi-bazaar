import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { lock, isOpen } from "./batch.repository";

/**
 * The one writer of `ListingBatchAnswer`: the record of an "Apply to these" and of a "Not sure" skip (bulk-photo-drop D7).
 * It never writes the batch itself, whose version the caller moves (`batchRepository.touch`); it takes the batch's row lock
 * only to order two answers of one batch, so "the last apply" means one thing.
 */

export interface AppliedProduct {
  productId: string;
  /** The answer is a measurement, stored apart from the facts. */
  measure: boolean;
  /** What the product held before, with who gave it; null when it held nothing. */
  previous: { value: string | number | boolean; origin: string } | null;
  /** The version the write returned, which Undo compares against. */
  version: number;
}

export type UndoClaim =
  | { kind: "ok"; factKey: string; products: AppliedProduct[] }
  | { kind: "notFound" } | { kind: "notLast" } | { kind: "already" };

export const batchAnswerRepository = {
  /** One apply, recorded after its writes; null when the batch is not this shop's open one. */
  async recordApply(orgId: string, batchId: string, factKey: string, answer: string | number | boolean, products: readonly AppliedProduct[]): Promise<string | null> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, batchId);
      if (!batch || !isOpen(batch)) return null;
      const row = await tx.listingBatchAnswer.create({ data: { batchId, kind: "APPLY", factKey, answer, products: products as unknown as Prisma.InputJsonValue }, select: { id: true } });
      return row.id;
    });
  },

  /** A "Not sure": nothing is written to any product, and the card leaves the queue for these (D7). */
  async recordSkip(orgId: string, batchId: string, factKey: string, productIds: readonly string[]): Promise<boolean> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, batchId);
      if (!batch || !isOpen(batch)) return false;
      await tx.listingBatchAnswer.create({ data: { batchId, kind: "SKIP", factKey, products: productIds.map((productId) => ({ productId })) } });
      return true;
    });
  },

  /**
   * Only the newest apply of the batch may be undone, once (Q10): it is marked first, under the lock, so a second tap finds it
   * taken. The product writes follow and each answers for itself.
   */
  async claimUndo(orgId: string, batchId: string, answerId: string, now: Date): Promise<UndoClaim> {
    return await prisma.$transaction(async (tx) => {
      const batch = await lock(tx, orgId, batchId);
      if (!batch || !isOpen(batch)) return { kind: "notFound" };
      const last = await tx.listingBatchAnswer.findFirst({ where: { batchId, kind: "APPLY" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
      if (!last) return { kind: "notFound" };
      if (last.id !== answerId) return { kind: "notLast" };
      if (last.undoneAt) return { kind: "already" };
      await tx.listingBatchAnswer.update({ where: { id: last.id }, data: { undoneAt: now } });
      return { kind: "ok", factKey: last.factKey, products: (last.products ?? []) as unknown as AppliedProduct[] };
    });
  },

  /** Gives the undo back when nothing was restored because the batch could not be read after the claim. */
  async releaseUndo(answerId: string): Promise<void> {
    await prisma.listingBatchAnswer.update({ where: { id: answerId }, data: { undoneAt: null } });
  },
};
