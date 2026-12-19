import type { SaleItem } from "@server/catalog/product-draft.types";

/** What a batch's queue row shows of its product (bulk-photo-drop D6). `version` is the one a save is compared against. */
export interface BatchProductSummary {
  id: string;
  name: string | null;
  thumbnail: string | null;
  version: number;
  onSale: boolean;
  /** What Put on sale would still refuse for, in programme Q12's order. */
  missing: SaleItem[];
}
