import { blankToNull } from "@server/shared/nullable";
import type { ProductMediaInput } from "@server/catalog/media";
import type { ProductPersistInput } from "@server/catalog/admin.product.types";
import { DRAFT_STEPS, type DraftStep, type ProductDraftFields } from "@server/catalog/product-draft.types";

/**
 * What a draft command writes: the draft input past the service's money seam (paise) with the answers the server
 * filled. `salePrice`, `activeSeconds` and `stepChanged` are the service's and never reach a column (Q32).
 */
export type DraftWrite = Omit<ProductDraftFields, "salePrice" | "mrp" | "facts" | "measurements" | "activeSeconds" | "stepChanged"> & {
  /** Paise. */
  mrpPaise?: number | null;
  answers?: Pick<ProductPersistInput, "facts" | "measurements">;
};

/** Pure: the `Product` columns a draft write names, and only those, so create and patch whitelist the same fields (Invariant 4). */
export function draftColumns(w: DraftWrite) {
  const text = (value: string | undefined) => (value === undefined ? undefined : blankToNull(value));
  return {
    name: text(w.name),
    description: text(w.description),
    price: w.price,
    currency: w.currency,
    categoryId: w.categoryId,
    tags: w.tags,
    flags: w.flags,
    sku: text(w.sku),
    mrpPaise: w.mrpPaise,
    barcode: text(w.barcode),
    keyFeatures: w.keyFeatures,
    lowStockThreshold: w.lowStockThreshold,
    weight: w.weight,
    kind: w.kind === undefined ? undefined : blankToNull(w.kind ?? undefined),
    familyId: w.familyId,
    brandId: w.brandId,
    draftStep: w.draftStep,
  };
}

/**
 * A draft's gallery and the cover it resolves to. Unlike `mediaWrite`, an empty gallery or one with no cover is
 * allowed: the first photograph becomes the cover, and no photograph means no cover yet.
 */
export function draftMediaWrite(media: ProductMediaInput[]) {
  const cover = media.find((item) => item.isThumbnail) ?? media.find((item) => item.kind === "IMAGE") ?? null;
  return {
    thumbnail: cover?.ref ?? null,
    rows: media.map((item, position) => ({
      kind: item.kind,
      ref: item.ref,
      description: blankToNull(item.description),
      isThumbnail: item === cover,
      slot: item.kind === "IMAGE" ? blankToNull(item.slot) : null,
      position,
    })),
  };
}

/** A stored step key, or null for one the closed set no longer holds. */
export const asDraftStep = (value: string | null): DraftStep | null => DRAFT_STEPS.find((step) => step === value) ?? null;

/** Whether a create body holds a change, as opposed to only saying how it was made (R1: the first change makes the draft). */
const NOT_CONTENT = new Set(["copyFrom", "draftStep", "activeSeconds", "stepChanged"]);
export const hasContent = (body: object): boolean =>
  Object.entries(body).some(([key, value]) => !NOT_CONTENT.has(key) && value !== undefined);
