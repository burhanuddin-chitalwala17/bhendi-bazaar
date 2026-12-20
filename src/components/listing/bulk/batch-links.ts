import { ROUTES } from "@server/shared/routes";

/** `from` value a product opened out of the queue carries; the edit page reads it (bulk-photo-drop R9, A12). */
export const BATCH_FROM = "batch";

/** A queue row's product in its own form, with the way back to the same row. */
export const batchRowHref = (orgId: string, productId: string): string =>
  `${ROUTES.org.editProduct(orgId, productId)}?from=${BATCH_FROM}&row=${encodeURIComponent(productId)}`;

/** The batch's page, scrolled to a row when one is named. */
export const batchHref = (orgId: string, rowId?: string | null): string =>
  rowId ? `${ROUTES.org.bulkPhotos(orgId)}?row=${encodeURIComponent(rowId)}` : ROUTES.org.bulkPhotos(orgId);

/**
 * Where a product opened from the queue goes Back, and what the link says (R9, A12, B4 Stale). `from` is matched against a
 * constant and never read as a path. The batch finishing while the form was open reads "Back to products".
 */
export function backFromBatch(orgId: string, from: unknown, row: unknown, productId: string, batchOpen: boolean): { href: string; toBatch: boolean } | null {
  if (from !== BATCH_FROM) return null;
  if (!batchOpen) return { href: ROUTES.org.products(orgId), toBatch: false };
  return { href: batchHref(orgId, typeof row === "string" && row !== "" ? row : productId), toBatch: true };
}
