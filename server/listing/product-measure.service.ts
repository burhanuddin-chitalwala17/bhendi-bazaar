import { productTypeRepository } from "./product-type.repository";
import { productService } from "@server/catalog/product.service";

import { countCopied, questionShare } from "./product-measure";
import { productMeasureRepository } from "./product-measure.repository";
import type { DraftSavedMeasure, MadeAs, MadeOnSaleMeasure } from "./product-measure.types";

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

  /** How each product was made, for the Drafts list's team label (D16). A product with no row is absent. */
  madeAs: (productIds: readonly string[]) => productMeasureRepository.madeAs(productIds),
};
