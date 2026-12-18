import { blankToNull } from "@server/shared/nullable";
import { coverOf, type ProductMediaInput } from "@server/catalog/media";
import type { ProductPersistInput } from "@server/catalog/admin.product.types";

// The pure data shapes product.repository.ts writes, split out of it so the file stays under its pin (listing-drafts D1,
// ADR-0083). They call no model, so the one-repository rule has nothing to count here.

/**
 * Pure, exported for tests: media rows for a Prisma nested create, in submitted order, plus the `thumbnail` the
 * cover resolves to.
 *
 * The two are built together and written together because they must never disagree
 * (D4b): `thumbnail` is a cache of the cover's `ref`, not an input. `coverOf` throws if
 * no item is flagged rather than falling back to the first image — a fallback here is
 * how an unset cover becomes survivable instead of loud (D4a).
 */
export function mediaWrite(media: ProductMediaInput[]) {
  return {
    thumbnail: coverOf(media).ref,
    rows: media.map((item, index) => ({
      kind: item.kind,
      ref: item.ref,
      description: blankToNull(item.description),
      isThumbnail: item.isThumbnail,
      slot: item.kind === "IMAGE" ? blankToNull(item.slot) : null,
      position: index,
    })),
  };
}

/**
 * MRP, barcode and key features as the form sent them (channel-listings D7), the same on create and
 * update (Invariant 4). Absent leaves the stored value: a client that never knew the field cannot clear it.
 */
export function listingIdentity(data: Pick<ProductPersistInput, "mrp" | "barcode" | "keyFeatures">) {
    return {
        ...(data.mrp === undefined ? {} : { mrpPaise: data.mrp }),
        ...(data.barcode === undefined ? {} : { barcode: blankToNull(data.barcode) }),
        ...(data.keyFeatures === undefined ? {} : { keyFeatures: data.keyFeatures }),
    };
}

/** An answer nobody gave: absent, or blank. */
export const isEmptyEntry = (entry: unknown) => {
    const value = (entry as { value?: unknown } | undefined)?.value;
    return value === undefined || value === null || String(value).trim() === "";
};
