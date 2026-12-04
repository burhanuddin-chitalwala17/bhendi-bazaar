import type { Prisma } from "@prisma/client";
import { catalogueDirty } from "@server/shared/jobs/catalogue-dirty.job";
import { catalogueRepository } from "./catalogue.repository";

/**
 * A WhatsApp item linked or left off after Done: its original goes with the next sync, in the settle's own
 * transaction, not with that night's full pass (import Q17). The dirty job is the queue path that never swallows a change (Q18).
 */
export async function takeOffOriginals(tx: Prisma.TransactionClient, orgId: string, listingIds: readonly string[]): Promise<void> {
  if ((await catalogueRepository.recordOriginals(tx, listingIds)) > 0) await catalogueDirty(tx, [orgId]);
}

/** Unsettled again (Bring back, Unlink) before its sync: the original stays on WhatsApp (import Q17). */
export async function keepOriginal(tx: Prisma.TransactionClient, listingId: string): Promise<void> {
  await catalogueRepository.keepOriginal(tx, listingId);
}
