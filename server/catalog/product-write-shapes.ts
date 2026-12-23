import { blankToNull } from "@server/shared/nullable";
import { coverOf, type ProductMediaInput } from "@server/catalog/media";
import type { ProductPersistInput } from "@server/catalog/admin.product.types";
import { prisma } from "@server/shared/prisma";
import type { MediaKind } from "@server/catalog/media";
import { mediaAssetRepository, type MediaDb } from "@server/catalog/media-asset.repository";
import { MEDIA_TAG } from "@server/catalog/media-library.types";

// The data shapes product.repository.ts writes, split out of it so the file stays under its pin (listing-drafts D1,
// ADR-0083). They call no Prisma model (`withAssetIds` goes through the asset repository), so the one-repository rule has nothing to count here.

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

/**
 * The asset behind each row (media-library trd D1). A stored file — a photograph or a hosted
 * video — is found by URL; a photograph with no ready asset links to nothing and the backfill
 * catches it later, so the write never waits on it. A YouTube video is the org's own reference,
 * created the moment a gallery first names it (R5a), because nothing else ever will. Exported
 * for tests.
 */
export async function withAssetIds<T extends { kind: MediaKind; ref: string }>(
    rows: T[],
    orgId: string,
    db: MediaDb = prisma,
    // A draft's gallery write leaves the tag to Put on sale: tagging updates an asset, which the quiet scope refuses (listing-drafts Q34).
    tag = true,
) {
    const imageIds = await mediaAssetRepository.idsByRefs(
        rows.filter((row) => row.kind !== "YOUTUBE").map((row) => row.ref),
        db,
    );
    // An image put in a gallery is a product photograph (ai-images/media-tags D3): every gallery write passes here.
    if (tag) await mediaAssetRepository.addTag([...imageIds.values()], MEDIA_TAG.PRODUCT, orgId, db);
    const videoRefs = [...new Set(rows.filter((row) => row.kind === "YOUTUBE").map((row) => row.ref))];
    const videoIds = await mediaAssetRepository.embedIdsByRefs(orgId, videoRefs, db);
    for (const ref of videoRefs) {
        if (videoIds.has(ref)) continue;
        const created = await mediaAssetRepository.createEmbed({ orgId, ref }, db);
        videoIds.set(ref, created.id);
    }
    return rows.map((row) => ({
        ...row,
        assetId: (row.kind === "YOUTUBE" ? videoIds : imageIds).get(row.ref) ?? null,
    }));
}
