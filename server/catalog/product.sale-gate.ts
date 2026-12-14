/**
 * Refusing a purchase of anything not on sale: archived (ADR-0029 decision 4) or never put on
 * sale (ADR-0088, listing-drafts D5).
 *
 * The same three-part shape bidding uses — pure rules in `product.visibility.ts`, the
 * query in the repository, the gate here — so nothing but a repository reads the
 * aggregate (Invariant 5). Listing filters are presentation; this is the control.
 */

import { productsRepository, type ProductDb } from "@server/catalog/product.read.repository";
import { ConflictError } from "@server/shared/domain-error";

/**
 * Refuse a purchase of anything that is not on sale.
 *
 * Throws rather than returning a flag: every caller's correct response is to abandon
 * the write, and inside a transaction that is what a throw does — the same shape, and
 * the same reasoning, as `assertNotUnderBidding`.
 *
 * Call it *inside* the order transaction and *after* the stock reservation. The
 * reservation takes the row lock that archiving also takes, so an archive committed
 * elsewhere is either already visible here and refused, or still queued behind this
 * transaction and lands after the order stands. One of the two wins.
 */
export async function assertOnSale(
  productIds: string[],
  db?: ProductDb
): Promise<void> {
  const refused = await productsRepository.notOnSaleAmong(productIds, db);
  if (refused.length === 0) return;
  // A buyer never saw a draft's name, which may be "test" or empty (ux.md): it is "That item".
  const names = refused.flatMap((row) => (row.draft || row.name === null ? [] : [row.name]));
  if (refused.length === 1) throw new ConflictError(`${names[0] ?? "That item"} is no longer available.`);
  throw new ConflictError(
    `${refused.length} items in your order are no longer available${names.length > 0 ? `: ${names.join(", ")}` : ""}.`
  );
}

/** Refuse a draft joining an offer or a listing, which an archived product may still join (listing-drafts D6, Q30). */
// Safe outside a transaction: a product goes from draft to on sale and never back.
export async function assertNotDraft(productIds: string[], field?: string, db?: ProductDb): Promise<void> {
  const drafts = (await productsRepository.notOnSaleAmong(productIds, db)).filter((row) => row.draft);
  if (drafts.length === 0) return;
  throw new ConflictError(`${drafts[0].name ?? "That product"} is still a draft. Put it on sale first.`, { field });
}
