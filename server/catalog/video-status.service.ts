import { MediaAssetKind } from "@prisma/client";
import { mediaAssetRepository } from "@server/catalog/media-asset.repository";
import { mediaAssetReadRepository } from "@server/catalog/media-asset.read.repository";
import { galleryStateOf, resolveVideoDerivatives, type ProductVideoStatusDto } from "@server/catalog/media";

/**
 * How a shop's hosted videos are doing, for a product editor holding rows it has not saved yet
 * (video-hosting spec R3): the saved gallery cannot answer for those, so the asset is asked.
 */
export const videoStatusService = {
  /** A URL that is not this org's video is left out, not refused: there is nothing to say about it. */
  async statuses(orgId: string, refs: string[]): Promise<ProductVideoStatusDto[]> {
    const found = await Promise.all(
      refs.map(async (ref) => {
        // A ref carries its org's folder, so the unscoped lookup finds this org's row; findForOrg is the guard.
        const asset = await mediaAssetRepository.findByRef(MediaAssetKind.VIDEO, ref);
        return asset ? await mediaAssetReadRepository.findForOrg(orgId, asset.id) : null;
      }),
    );
    return found.flatMap((row) =>
      row
        ? [{ ref: row.ref, state: galleryStateOf(row.state), durationMs: row.durationMs, ...resolveVideoDerivatives(row.derivatives, row.posterAsset) }]
        : [],
    );
  },
};
