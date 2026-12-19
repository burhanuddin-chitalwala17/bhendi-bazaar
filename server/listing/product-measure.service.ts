import { writingService } from "@server/content/writing.service";
import { SUGGESTION_FIELDS, type SuggestionMarks } from "@server/catalog/suggestion-marks.types";
import { assistAskRepository } from "./assist-ask.repository";
import { outcomeCounts, suggestedWith, type SuggestionCurrent } from "./suggestion-outcome";
import { productTypeRepository } from "./product-type.repository";
import { productService } from "@server/catalog/product.service";

import { countCopied, questionShare } from "./product-measure";
import { productMeasureRepository } from "./product-measure.repository";
import type { DraftSavedMeasure, MadeAs, MadeOnSaleMeasure, SwitchedTo } from "./product-measure.types";

/** Written after the command commits and never failing it: a measure that cannot be recorded is logged, not a lost save (D14). */
async function softly(what: string, productId: string, write: () => Promise<void>): Promise<void> {
  try {
    await write();
  } catch (error) {
    console.error("[product-measure] not recorded", { what, productId, error });
  }
}

/** Listing's public face of `ProductMeasure`: catalog calls it after a draft command, a sheet or a marketplace settle. */
export const productMeasureService = {
  draftSaved: ({ copied, ...m }: DraftSavedMeasure) =>
    softly("draft saved", m.productId, () => productMeasureRepository.saved({ ...m, answeredByCopy: copied ? countCopied(copied) : undefined }, new Date())),

  draftRemoved: (productId: string, orgId: string) => softly("draft removed", productId, () => productMeasureRepository.removed(productId, orgId, new Date())),

  /** At Put on sale: the share of the type's questions the shop answered itself, from the answers as saved. */
  putOnSale: (productId: string, orgId: string) =>
    softly("put on sale", productId, async () => {
      const product = await productService.marketplaceFacts(orgId, productId);
      const type = product?.productType ? await productTypeRepository.byKey(product.productType) : null;
      await productMeasureRepository.putOnSale(productId, orgId, questionShare(type, product?.facts, product?.measurements), new Date());
    }),

  /** Products made on sale without a draft: a sheet row, a marketplace listing, or one saved for the first time since before drafts. */
  madeOnSale: (orgId: string, madeAs: MadeAs, items: readonly MadeOnSaleMeasure[]) =>
    softly("made on sale", items[0]?.productId ?? orgId, () => productMeasureRepository.madeOnSale(orgId, madeAs, items)),

  /** After a suggestion was asked for: it was asked, whether anything was filled, and the time the org waited (R16). */
  suggested: (productId: string, orgId: string, m: { applied: boolean; waitMs: number }) =>
    softly("suggestion asked", productId, () => productMeasureRepository.suggested(productId, orgId, m)),

  /**
   * At Put on sale and at the first save of a product on sale that carries marks (D17): each suggested field is judged
   * against the reply its mark names. `held` is what the product still marked; the asks remember the fields an edit unmarked.
   * Counted once, and nothing is counted for a product no suggestion touched.
   */
  suggestionOutcome: (productId: string, orgId: string, held: SuggestionMarks, current: SuggestionCurrent) =>
    softly("suggestion outcome", productId, async () => {
      const suggested = suggestedWith(held, await assistAskRepository.appliedOn(`product:${productId}`));
      const ids = [...new Set(SUGGESTION_FIELDS.flatMap((field) => (suggested[field] ? [suggested[field]] : [])))];
      if (ids.length === 0) return;
      const counts = outcomeCounts(suggested, current, await writingService.repliesOf(ids, orgId));
      await productMeasureRepository.suggestionOutcome(productId, orgId, counts, new Date());
    }),

  /** The seller moved between the chat and the form, at this question (listing-chat D11). */
  switched: (productId: string, orgId: string, to: SwitchedTo, question: string | null) =>
    softly("switch", productId, () => productMeasureRepository.switched(productId, orgId, to, question)),

  /** How each product was made, for the Drafts list's team label (D16). A product with no row is absent. */
  madeAs: (productIds: readonly string[]) => productMeasureRepository.madeAs(productIds),
};
