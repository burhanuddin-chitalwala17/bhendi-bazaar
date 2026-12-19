import { productService } from "@server/catalog/product.service";
import { NotFoundError } from "@server/shared/domain-error";

import { channelReadinessService } from "./channel-readiness.service";
import { FACT_DECLARATIONS, type FactKey } from "./listing-facts";
import { marketplaceAsks, rankQuestions } from "./listing-questions";
import type { ListingQuestionsDTO } from "./listing-questions.types";
import { listingValueRepository } from "./listing-value.repository";
import { productTypeRepository } from "./product-type.repository";

/** A product as the batch's queue holds it: the type and answers a question list is worked out from (bulk-photo-drop D7). */
export interface QuestionSubject {
  id: string;
  productType: string | null;
  kind: string | null;
  facts: unknown;
  measurements: unknown;
}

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

  /**
   * The same questions for many products at once (bulk-photo-drop D7): the types, each type's channel register and the value
   * lists are read once for all of them, so a queue of twenty costs what one product does plus its answers.
   */
  async forProducts(orgId: string, subjects: readonly QuestionSubject[]): Promise<Map<string, ListingQuestionsDTO>> {
    const out = new Map<string, ListingQuestionsDTO>();
    const typed = subjects.filter((subject) => subject.productType);
    for (const subject of subjects) if (!subject.productType) out.set(subject.id, { questions: [], noType: true });
    if (typed.length === 0) return out;

    const types = await productTypeRepository.byKeys(typed.map((subject) => subject.productType!));
    const lists = [...types.values()].flatMap((type) => type.facts.map((fact) => FACT_DECLARATIONS[fact as FactKey]?.list).filter((list): list is string => !!list));
    const [verdicts, options] = await Promise.all([
      channelReadinessService.forProducts(orgId, typed.map((subject) => ({ id: subject.id, productType: subject.productType, kind: subject.kind, facts: subject.facts }))),
      listingValueRepository.byLists(lists, orgId),
    ]);
    for (const subject of typed) {
      const type = types.get(subject.productType!);
      out.set(subject.id, type
        ? { questions: rankQuestions({ type, facts: subject.facts, measurements: subject.measurements, asks: marketplaceAsks(verdicts.get(subject.id) ?? []), options }), noType: false }
        : { questions: [], noType: true });
    }
    return out;
  },
};
