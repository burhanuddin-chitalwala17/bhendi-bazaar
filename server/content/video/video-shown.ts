import type { VideoReadRow } from "@server/content/video/video-read.repository";

/**
 * The shown-to-buyers copy (video-input D7): the original goes into the shop's media library through catalog's `importVideo`,
 * which unit 3 builds. Until then there is nothing to call, so this answers null, and the read keeps its private video and waits:
 * `DONE` with `showToBuyers` and no `shownAssetId` is the unfinished state the job reclaims (D4.1), so unit 3 only has to fill this in.
 * Returns the media asset's id once it exists, null while it cannot be made.
 */
export async function copyToLibrary(_read: VideoReadRow, _original: Buffer): Promise<string | null> {
  return null;
}
