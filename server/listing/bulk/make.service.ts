import { mediaBulkService } from "@server/catalog/media-bulk.service";
import { productService } from "@server/catalog/product.service";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { listingValueRepository } from "../listing-value.repository";
import { LIST } from "../listing-facts";
import { productFamilyService } from "../product-family.service";
import { productMeasureService } from "../product-measure.service";
import { MADE_AS } from "../product-measure.types";
import { batchRepository } from "./batch.repository";
import { batchReadRepository } from "./batch.read.repository";
import { colourAnswer, coloursOf } from "./make";
import { BATCH_MESSAGE, type BatchVersionDTO } from "./batch.types";

/**
 * Making a batch's drafts (bulk-photo-drop D5). One transaction per group: the draft (and its family), the group's product
 * id and the job that writes its suggestion commit together, so a redelivered job finds the group made and skips it (H2).
 * Every read the draft needs is done before its transaction opens.
 */

function refusal(kind: string): DomainError {
  switch (kind) {
    case "notFound": return new NotFoundError(BATCH_MESSAGE.NOT_FOUND);
    case "tooMany": return new ConflictError(BATCH_MESSAGE.TOO_MANY_PRODUCTS);
    case "nothingToMake": return new ConflictError(BATCH_MESSAGE.NOTHING_TO_MAKE);
    default: return new ConflictError(BATCH_MESSAGE.CANNOT_MAKE);
  }
}

export const makeService = {
  /** `POST [id]/make` (free: a shop without AI listing still makes drafts from its photos, D12). */
  async request(orgId: string, batchId: string, activeSeconds?: number): Promise<BatchVersionDTO> {
    const result = await batchRepository.requestMake(orgId, batchId, activeSeconds);
    if (result.kind !== "ok") throw refusal(result.kind === "notOpen" ? "notGrouped" : result.kind);
    return { state: result.state, version: result.version };
  },

  /**
   * The `listing.bulk-make` job. Each group is its own transaction; one made already is skipped. When every group is made the
   * batch is in the queue (or closed, if a close was asked for meanwhile). On the last attempt a failure returns the batch to
   * `GROUPED`, the groups already made keeping their drafts (H6).
   */
  async run(orgId: string, batchId: string, finalAttempt = false): Promise<void> {
    try {
      const claim = await batchReadRepository.claimMake(orgId, batchId);
      if (!claim) return;
      const colours = (await listingValueRepository.byLists([LIST.COLOUR], orgId))[LIST.COLOUR] ?? [];
      for (const groupId of claim.groupIds) {
        const group = await batchReadRepository.groupToMake(orgId, batchId, groupId);
        if (!group) continue;
        const refs = await mediaBulkService.imageRefs(orgId, group.photoAssetIds);
        const photoRefs = group.photoAssetIds.flatMap((id) => (refs.has(id) ? [refs.get(id)!] : []));
        const named = coloursOf({ colours: (group.colours ?? {}) as Record<string, string>, photoAssetIds: group.photoAssetIds })[0];
        const colour = group.familyKey && named ? colourAnswer(named, colours) : null;
        const productId = await batchRepository.makeGroup(orgId, batchId, groupId, new Date(), async (tx, row, siblingFamily) => {
          const familyId = row.familyKey ? (siblingFamily ?? (await productFamilyService.createForBatchIn(tx, orgId, row.label)).id) : null;
          const draft = await productService.batchDraftIn(tx, orgId, { photoRefs, familyId, colour });
          return { productId: draft.id, familyId };
        });
        if (productId) await productMeasureService.draftSaved({ productId, orgId, madeAs: MADE_AS.BULK });
      }
      await batchRepository.endMake(orgId, batchId, new Date(), false);
    } catch (error) {
      if (!finalAttempt) throw error;
      console.error(`[listing] making batch ${batchId} gave up: ${error instanceof Error ? error.name : "error"}`);
      await batchRepository.endMake(orgId, batchId, new Date(), true);
    }
  },
};

