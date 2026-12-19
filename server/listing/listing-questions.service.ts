import { productService } from "@server/catalog/product.service";
import { NotFoundError } from "@server/shared/domain-error";

import { channelReadinessService } from "./channel-readiness.service";
import { FACT_DECLARATIONS, type FactKey } from "./listing-facts";
import { marketplaceAsks, rankQuestions } from "./listing-questions";
import type { ListingQuestionsDTO } from "./listing-questions.types";
import { listingValueRepository } from "./listing-value.repository";
import { productTypeRepository } from "./product-type.repository";

/**
 * What buyers will still want to know about a product (ai-listing-assist D14; R7, Q17), from the type and
 * readiness computed inline, so it follows the saved answers at once and needs no model and no worker.
 */
export const listingQuestionsService = {
  async forProduct(orgId: string, productId: string): Promise<ListingQuestionsDTO> {
    // Null when the product is not this shop's: the id in the path is the caller's to choose.
    const product = await productService.factsIncludingDraft(orgId, productId);
    if (!product) throw new NotFoundError("Product not found");
    const type = await productTypeRepository.byKey(product.productType);
    // No type yet: the minimum's open items join here once listing-drafts' saleMinimum exists (decisions Q40).
    if (!type) return { questions: [], noType: true };

    const lists = type.facts.map((fact) => FACT_DECLARATIONS[fact as FactKey]?.list).filter((list): list is string => !!list);
    const [verdicts, options] = await Promise.all([
      // The saved path: the GET carries no unsaved input (decisions Q41).
      channelReadinessService.forProduct(orgId, { productType: type.key, kind: product.kind, facts: product.facts }),
      listingValueRepository.byLists(lists, orgId),
    ]);
    return {
      questions: rankQuestions({ type, facts: product.facts, measurements: product.measurements, asks: marketplaceAsks(verdicts), options }),
      noType: false,
    };
  },
};
