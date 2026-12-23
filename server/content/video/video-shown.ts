import { mediaImportService } from "@server/catalog/media-import.service";
import { productService } from "@server/catalog/product.service";
import type { VideoReadRow } from "@server/content/video/video-read.repository";

/**
 * The shown-to-buyers copy (video-input D7): the original goes into the shop's media library through catalog's `importVideo`, which
 * hashes it, so a retry after a crash finds the first asset and never imports twice; catalog starts the transcode as an upload's
 * confirm does. On a draft it then joins the gallery after what is there (a video is never the cover), moving the version so a device
 * adopts it before its next autosave; a product on sale takes nothing here, the asset waits in `shownAssetId` for `use`, which hands
 * it to the form (Q15). Returns the media asset's id once it exists, null when it could not be made (the read waits and is reclaimed).
 */
export async function copyToLibrary(read: VideoReadRow, original: Buffer): Promise<string | null> {
  const asset = await mediaImportService.importVideo(read.orgId, read.userId, original, read.mime);
  await appendShown(read, asset.ref);
  return asset.assetId;
}

/** Adds the shown video to a draft's gallery; a no-op for a product on sale or one already holding it. */
export async function appendShown(read: Pick<VideoReadRow, "orgId" | "productId">, ref: string): Promise<void> {
  await productService.appendToGallery(read.orgId, read.productId, [{ kind: "VIDEO", ref }], null);
}
