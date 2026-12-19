import { productService } from "@server/catalog/product.service";
import { NotFoundError } from "@server/shared/domain-error";

import { channelReadinessService } from "./channel-readiness.service";
import { FACT_DECLARATIONS, type FactKey } from "./listing-facts";
import type { SaleItem } from "@server/catalog/product-draft.types";
import { chatQuestions, marketplaceAsks, rankQuestions } from "./listing-questions";
import type { ChatQuestionsDTO, ListingQuestionsDTO } from "./listing-questions.types";
import { listingValueRepository } from "./listing-value.repository";
import { productTypeRepository } from "./product-type.repository";

/** The product's saved answers, its type and what each marketplace calls missing: what both lists rank. */
async function load(orgId: string, productId: string) {
  // Null when the product is not this shop's: the id in the path is the caller's to choose.
  const product = await productService.factsIncludingDraft(orgId, productId);
  if (!product) throw new NotFoundError("Product not found");
  const type = await productTypeRepository.byKey(product.productType);
  if (!type) return { type: null };

  const lists = type.facts.map((fact) => FACT_DECLARATIONS[fact as FactKey]?.list).filter((list): list is string => !!list);
  const [verdicts, options] = await Promise.all([
    // The saved path: the GET carries no unsaved input (decisions Q41).
    channelReadinessService.forProduct(orgId, { productType: type.key, kind: product.kind, facts: product.facts }),
    listingValueRepository.byLists(lists, orgId),
  ]);
  return { type: { type, facts: product.facts, measurements: product.measurements, asks: marketplaceAsks(verdicts), options } };
}

/**
 * What buyers will still want to know about a product (ai-listing-assist D14; R7, Q17), from the type and readiness computed
 * inline, so it follows the saved answers at once and needs no model and no worker.
 */
export const listingQuestionsService = {
  async forProduct(orgId: string, productId: string): Promise<ListingQuestionsDTO> {
    const { type } = await load(orgId, productId);
    // No type yet: the minimum's open items join in the chat's list (`forChat`); the form's stays empty (decisions Q40).
    if (!type) return { questions: [], noType: true };
    return { questions: rankQuestions(type), noType: false };
  },

  /**
   * The chat's walk (listing-chat D2): the sale minimum's open items, then the type's facts by section. `missing` is what
   * `saleMinimum` still lacks, which the caller read with the product so the two never disagree.
   */
  async forChat(orgId: string, productId: string, missing: readonly SaleItem[]): Promise<ChatQuestionsDTO> {
    const { type } = await load(orgId, productId);
    return { questions: chatQuestions({ missing, type }), noType: !type };
  },
};
