"use client";

import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { MediaThumb } from "@/components/product/media-thumb";
import { PHOTO_TILE_COPY } from "./draft-copy";
import { TILE_STATUS, type PhotoTile } from "./useWaitingPhotos";

const STATUS_WORDS = {
  [TILE_STATUS.WAITING]: PHOTO_TILE_COPY.waiting,
  [TILE_STATUS.UPLOADING]: PHOTO_TILE_COPY.uploading,
  [TILE_STATUS.FAILED]: PHOTO_TILE_COPY.failed,
} as const;

/**
 * Photographs that wait on the device (ux.md S2 Partial and Retryable): each tile on its own — Waiting to upload,
 * Uploading, Couldn't upload with Try again, or a file refused for itself with its reason and Remove. With no
 * connection the gallery's own Add cannot work, so this offers its own.
 */
export function PhotoTiles({
  tiles,
  online,
  onAdd,
  onRetry,
  onRemove,
}: {
  tiles: PhotoTile[];
  online: boolean;
  onAdd: (files: File[]) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  if (tiles.length === 0 && online) return null;
  return (
    <div className="space-y-3">
      {!online && (
        <div className="space-y-2 rounded-card border border-warning/40 bg-warning/10 p-3">
          <p className="text-small text-foreground">{PHOTO_TILE_COPY.offlineHint}</p>
          <Button type="button" variant="outline" size="lg" onClick={() => input.current?.click()}>
            <Icon name="camera" /> {PHOTO_TILE_COPY.addOffline}
          </Button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              if (files.length > 0) onAdd(files);
            }}
          />
        </div>
      )}
      {tiles.length > 0 && (
        <ul className="space-y-2" aria-label={PHOTO_TILE_COPY.list}>
          {tiles.map((tile) => (
            <li key={tile.id} className="flex items-center gap-3 rounded-card border border-border bg-card p-2">
              {tile.preview ? <MediaThumb item={{ kind: "IMAGE", ref: tile.preview, isThumbnail: false, slot: null }} preview={tile.preview} /> : <span className="size-16 shrink-0 rounded-field bg-muted" aria-hidden />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-small font-medium text-foreground">{tile.name}</p>
                <p role="status" className={tile.status === TILE_STATUS.REFUSED || tile.status === TILE_STATUS.FAILED ? "text-caption text-destructive" : "text-caption text-muted-foreground"}>
                  {tile.status === TILE_STATUS.REFUSED ? PHOTO_TILE_COPY.refused(tile.reason ?? "") : STATUS_WORDS[tile.status]}
                </p>
              </div>
              {tile.status === TILE_STATUS.FAILED && (
                <Button type="button" variant="outline" size="sm" onClick={() => onRetry(tile.id)}>
                  {PHOTO_TILE_COPY.tryAgain}
                </Button>
              )}
              {tile.status !== TILE_STATUS.UPLOADING && (
                <Button type="button" variant="ghost" size="sm" onClick={() => onRemove(tile.id)}>
                  {PHOTO_TILE_COPY.remove}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
