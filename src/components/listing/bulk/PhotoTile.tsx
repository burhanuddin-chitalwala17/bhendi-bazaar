"use client";

import { Button } from "@/components/ui/button";
import { ThumbPicture } from "@/components/product/media-thumb";
import { cn } from "@/lib/utils";
import { BULK_COPY } from "./bulk-copy";
import { TILE, type PickTile } from "./batch-tiles";

/** The words and numbers that sit on a photograph, on the ground the contrast gate checks. */
const ON_PHOTO = "rounded-full bg-photo-scrim px-2 py-0.5 text-caption text-on-photo";
const SIZES = "(min-width: 1024px) 16vw, (min-width: 768px) 25vw, 33vw";

const STATE_WORDS = {
  [TILE.PICKED]: null,
  [TILE.WAITING]: BULK_COPY.tile.waiting,
  [TILE.UPLOADING]: BULK_COPY.tile.uploading,
  [TILE.UPLOADED]: BULK_COPY.tile.uploaded,
  [TILE.FAILED]: BULK_COPY.tile.failed,
} as const;

/** One photograph of the pick screen (B1): the phone's own copy while it is there, with how far it has got. */
export function PhotoTile({ tile, onRetry }: { tile: PickTile; onRetry?: (clientKey: string) => void }) {
  const words = STATE_WORDS[tile.state];
  return (
    <li className="relative aspect-square w-full overflow-hidden rounded-card bg-muted">
      {(tile.preview || tile.stored) && (
        <ThumbPicture item={{ kind: "IMAGE", ref: tile.stored ?? tile.preview ?? "", isThumbnail: false, slot: null }} preview={tile.stored ? null : tile.preview} poster={null} sizes={SIZES} />
      )}
      {words && (
        <span className={cn("absolute bottom-1 left-1 max-w-[calc(100%-0.5rem)] truncate", ON_PHOTO)} role="status">
          {words}
        </span>
      )}
      {tile.state === TILE.FAILED && onRetry && (
        <Button type="button" size="sm" variant="secondary" className="absolute right-1 top-1" onClick={() => onRetry(tile.clientKey)}>
          {BULK_COPY.tile.tryAgain}
        </Button>
      )}
    </li>
  );
}
