import { productsService } from "@server/catalog/admin.product.service";
import { NotFoundError } from "@server/shared/domain-error";
import { batchReadRepository } from "./batch.read.repository";
import { batchRepository } from "./batch.repository";
import { batchService } from "./batch.service";
import { refusalOf, selectedFrom } from "./selection";
import type { PutOnSaleChannelsDTO as SaleChannels } from "@server/catalog/product-draft.types";
import { BATCH_MESSAGE, BATCH_STATE, PRODUCT_REFUSAL, type SaleOutcomeDTO, type SelectionSaleResult } from "./batch.types";

/**
 * Putting a ticked selection on sale (bulk-photo-drop D9, R10, Q14, Q16, Q18). Each product is its own Put on sale, one after
 * another, so one's failure never undoes another's sale (programme Q45). Each product carries the marketplaces the route kept
 * for it (sale-preview D5); listing never imports channels, so it is handed the lists and passes each to catalog's sale.
 */
export const saleService = {
  /** The preview's check: the ticked products must be this open batch's, the same refusal every selection makes (D5). */
  async assertSelection(orgId: string, batchId: string, productIds: readonly string[]): Promise<void> {
    await selectedFrom(orgId, batchId, productIds);
  },

  async putOnSale(orgId: string, userId: string, batchId: string, products: ReadonlyArray<{ productId: string; seenVersion: number }>, activeSeconds?: number, kept: ReadonlyMap<string, SaleChannels> = new Map()): Promise<SelectionSaleResult> {
    const basis = await selectedFrom(orgId, batchId, products.map((p) => p.productId));
    const outcomes: SaleOutcomeDTO[] = [];
    for (const chosen of products) {
      const product = basis.get(chosen.productId);
      if (!product) { outcomes.push({ productId: chosen.productId, name: null, status: "failed", reason: PRODUCT_REFUSAL.GONE }); continue; }
      // Already on sale: put on sale elsewhere since the queue was read, so it is the stale case (B7 Refused), not a second sale.
      if (product.onSale) { outcomes.push({ productId: product.id, name: product.name, status: "failed", reason: PRODUCT_REFUSAL.CHANGED }); continue; }
      try {
        const channels = kept.get(product.id);
        const result = await productsService.putOnSale(product.id, orgId, { seenVersion: chosen.seenVersion, startListings: channels?.kept }, { userId, team: false });
        outcomes.push(result.status === "onSale"
          ? { productId: product.id, name: product.name, status: "onSale", version: result.product.version, ...(channels ? { channels } : {}) }
          : { productId: product.id, name: product.name, status: "missing", missing: result.missing, ...(result.reason ? { reason: result.reason } : {}) });
      } catch (error) {
        outcomes.push({ productId: product.id, name: product.name, status: "failed", reason: refusalOf(error, "put on sale") });
      }
    }
    await batchRepository.touch(orgId, batchId, activeSeconds);
    // The commands that can end a batch finish it; a read never does (D1).
    await batchService.finishIfDone(orgId, batchId);
    const head = await batchReadRepository.headOf(orgId, batchId);
    if (!head) throw new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    const count = (status: SaleOutcomeDTO["status"]) => outcomes.filter((o) => o.status === status).length;
    return { onSale: count("onSale"), missing: count("missing"), failed: count("failed"), products: outcomes, finished: head.state === BATCH_STATE.FINISHED, state: head.state, version: head.version };
  },
};
