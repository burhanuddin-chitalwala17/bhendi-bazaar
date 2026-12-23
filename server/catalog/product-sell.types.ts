/** What "Where it will sell" reads of a product, whether a draft or on sale (sale-preview D1). Server-side only. */
export interface ProductSellBasis {
  id: string;
  onSale: boolean;
  archived: boolean;
  productType: string | null;
  kind: string | null;
  familyId: string | null;
  /** The stored answers, as readiness reads them. */
  facts: Record<string, unknown>;
  description: string;
  /** The addresses of the product's photographs, gallery order. */
  photoRefs: string[];
  stock: number;
  /** An open bidding event holds it out of normal sale. */
  biddingHeld: boolean;
  /** How many fields still hold a suggestion nobody has checked (ai-listing-assist D15). */
  suggestionMarks: number;
}
