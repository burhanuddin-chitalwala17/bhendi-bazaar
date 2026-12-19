import { MAX_MEDIA_PER_PRODUCT } from "@server/catalog/media";
import { MEDIA_MANAGER_NOTICE_COPY } from "@/components/product/media-copy";

/** A photo waiting in the crop sheet: what was picked, what will be stored, and where it goes. */
export interface QueuedPhoto {
  id: string;
  picked: File;
  /** Reduced already, so the crop rectangle is measured on the picture that becomes the source (trd D6a). */
  ready: File;
  /**
   * What the frame shows. Made here, where the photo joins the queue, and released where it
   * leaves — an object URL made during a render and released by an effect's cleanup does not
   * survive a development remount, and the frame then has nothing to show.
   */
  previewUrl: string;
  slot: string | null;
}

/** Everything a queued photo holds that the browser will not collect on its own. */
export function releasePreviews(photos: readonly QueuedPhoto[]): void {
  photos.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
}

export const CAPACITY_NOTICE = `A product can have at most ${MAX_MEDIA_PER_PRODUCT} gallery items`;
export const WAIT_NOTICE = MEDIA_MANAGER_NOTICE_COPY.wait;
/** The "Add more" tile's menu key; a slot's menu is keyed by the slot. */
export const EXTRA_TILE = "extra";

/** "2 photos still uploading" (product-form ux "Slow"); a video batch says videos. */
export function stillUploading(left: number, kind: "photo" | "video"): string {
  return `${left} ${kind}${left === 1 ? "" : "s"} still uploading`;
}

