import { productService } from "@server/catalog/product.service";
import type { BatchProductBasis } from "@server/catalog/product-batch.types";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { batchReadRepository } from "./batch.read.repository";
import { BATCH_MESSAGE, BATCH_STATE, PRODUCT_REFUSAL, type ProductOutcomeDTO, type ProductRefusal } from "./batch.types";

/** What every command on a ticked selection shares (bulk-photo-drop D7 to D9): the products must be this batch's, and each outcome is its own. */

/** How one product's failed write is told to the device: changed or on sale since (409), removed (404), refused by a rule (400), anything else. */
export function refusalOf(error: unknown, context: string): ProductRefusal {
  if (error instanceof ConflictError) return PRODUCT_REFUSAL.CHANGED;
  if (error instanceof NotFoundError) return PRODUCT_REFUSAL.GONE;
  if (error instanceof DomainError) return PRODUCT_REFUSAL.INVALID;
  console.error(`[listing] ${context} failed for one product: ${error instanceof Error ? error.name : "error"}`);
  return PRODUCT_REFUSAL.ERROR;
}

export const refused = (productId: string, name: string | null, reason: ProductRefusal): ProductOutcomeDTO => ({ productId, name, status: "refused", reason });

/**
 * The shop's open batch with drafts being made or made, and every chosen product one of its own. A product of another batch
 * or shop is never reached by naming its id (the request is refused whole), and the products are then read once for the writes.
 */
export async function selectedFrom(orgId: string, batchId: string, productIds: readonly string[]): Promise<Map<string, BatchProductBasis>> {
  const batch = await batchReadRepository.membersOf(orgId, batchId);
  if (!batch) throw new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
  if (batch.state !== BATCH_STATE.MAKING && batch.state !== BATCH_STATE.QUEUE) throw new ConflictError(BATCH_MESSAGE.NOT_IN_QUEUE);
  const members = new Set(batch.productIds);
  if (productIds.some((id) => !members.has(id))) throw new DomainError(BATCH_MESSAGE.NO_SUCH_GROUP, { field: "products" });
  return await productService.batchBasis(orgId, productIds);
}
