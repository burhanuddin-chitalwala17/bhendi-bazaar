import type { BrandDto } from "@server/catalog/brand.types";
import type { UploadEndpoints } from "@/lib/image/upload-endpoints";
import type React from "react";
import type { ProductTypeRecord } from "@server/listing/product-type.types";
import type { ProductFormInput, ProductDetails } from "@/components/product/console/types";
import type { OrgSummary } from "@/domain/org";
import type { ProductCopySource } from "@server/catalog/admin.product.types";
import type { LocationOption } from "./ProductOrgShippingFields";
import type { DraftStep } from "@server/catalog/product-draft.types";

export interface ProductFormProps {
  product?: ProductDetails;
  /** Create only: another of the org's products whose descriptive fields seed this one. */
  copySource?: ProductCopySource | null;
  /**
   * Carrying `parentId`, `shotList` and `productType` lets the form resolve, per category, both
   * the gallery's slots (media-library D4) and the questions this product is asked
   * (listing-vocabulary/categories D1a) — the same walks the server does, so what is asked is
   * what is stored.
   */
  categories?: {
    id: string;
    name: string;
    parentId?: string | null;
    shotList?: unknown;
    productType?: unknown;
  }[];
  /** The question sets, read by the page: they are rows now, so the form cannot import them. */
  productTypes?: ProductTypeRecord[];
  /** The answers for the category the page rendered with; others are fetched on change. */
  listingValues?: Record<string, Array<{ key: string; label: string; orgId: string | null }>>;
  /** Which level supplied each filled-in value, so the form can say so (inherited-facts R3). */
  factOrigins?: Partial<Record<string, string>>;
  /** The org's families, for the picker; a new one is made from the form itself (variants R2). */
  families?: Array<{ id: string; name: string }>;
  /** The shop's brands, for the Brand picker. */
  brands?: BrandDto[];
  /** The shop's own country of origin, for a product whose brand names none (A4). */
  shopCountry?: string | null;
  orgs?: OrgSummary[];
  /** The org's pickup locations; the form shows a stock input per active one. */
  locations?: LocationOption[];
  onSubmit: (
    data: ProductFormInput,
  ) => Promise<ProductDetails | null | undefined>;
  onCancel: () => void;
  isSubmitting?: boolean;
  readOnly?: boolean;
  /**
   * The presign route for image uploads — the org portal passes its member-guarded one.
   * The bytes go browser-to-store, so this route only signs (ADR-0028).
   */
  uploadEndpoints?: UploadEndpoints;
  /** The shop sells on another channel, so readiness hints are asked for (R5). */
  sellsElsewhere?: boolean;
  /** The Bhendi Bazaar team acting for this shop: a banner, a required reason, its own words (R10, D11). */
  team?: { shopName: string };
  /** Edit only: a save goes here, the screen that opened the form (navigation-flows R2). */
  returnTo?: string;
  /** A new product was put on sale: the container sends the team or Home's setup list on from here (R18). */
  onSold?: (product: { id: string }) => void;
  /** The step to open on, from the chat's Switch to form (listing-chat C10); a draft's own last step otherwise. */
  openAt?: DraftStep;
  /** The first change made the draft: its id, so a header action can point at the product's chat (listing-chat D10). */
  onDraftMade?: (id: string) => void;
}
