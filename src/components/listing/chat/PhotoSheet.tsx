"use client";

import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/shared/overlays/form-dialog";
import { MediaThumb } from "@/components/product/media-thumb";
import { TILE_STATUS, type PhotoTile } from "@/components/shared/forms/product/useWaitingPhotos";
import { ASSIST_COPY } from "@/components/shared/forms/product/assist-copy";
import { NOTES_COUNTER_FROM, NOTES_MAX_CHARS, PANEL, type PanelState } from "@/components/shared/forms/product/assist-panel";
import { VideoLink } from "@/components/listing/video/VideoLink";
import type { VideoAdd } from "@/components/listing/video/useVideoAdd";
import { PHOTO_COPY } from "./chat-copy";
import { SLOTS } from "./chat-photos";
import type { ChatPhotos } from "./useChatPhotos";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  photos: ChatPhotos;
  panel: PanelState;
  notes: string;
  onNotes: (text: string) => void;
  online: boolean;
  writing: boolean;
  onWrite: () => void;
  onMyself: () => void;
  video: VideoAdd;
  /** Whether a video would count as another product today (the sheet says so only then). */
  counts: boolean;
}

type Item = { kind: "landed"; url: string } | { kind: "tile"; tile: PhotoTile };

/** What the sheet says for a tap that went nowhere (C2 Empty, Retryable, Refused): the same words the form's panel uses. */
function sayings(panel: PanelState, online: boolean): string | null {
  switch (panel.kind) {
    case PANEL.NO_PHOTO: return PHOTO_COPY.addAPhotoFirst;
    case PANEL.PHOTOS_FAILED: return ASSIST_COPY.photosFailed;
    case PANEL.WAITING_UPLOAD: return ASSIST_COPY.waitingUpload;
    case PANEL.OFFLINE: return ASSIST_COPY.offline;
    case PANEL.REFUSED: return panel.message ?? null;
    case PANEL.UNAVAILABLE_NOW: return ASSIST_COPY.unavailable;
    default: return online ? null : ASSIST_COPY.offline;
  }
}

function Slot({ item, label, photos, onPick }: { item: Item | undefined; label: string; photos: ChatPhotos; onPick: () => void }) {
  if (!item) {
    return (
      <Button type="button" variant="outline" className="h-auto min-h-24 flex-col gap-1 whitespace-normal" aria-label={PHOTO_COPY.slotAria(label)} onClick={onPick}>
        <Icon name="camera" />
        <span className="text-small">{label}</span>
      </Button>
    );
  }
  if (item.kind === "landed") {
    return (
      <div className="space-y-1">
        <div className="relative aspect-square overflow-hidden rounded-field"><MediaThumb item={{ kind: "IMAGE", ref: item.url, isThumbnail: false, slot: null }} preview={null} tile /></div>
        <p className="text-caption text-muted-foreground">{label}</p>
      </div>
    );
  }
  const { tile } = item;
  const words = tile.status === TILE_STATUS.REFUSED ? tile.reason ?? "" : tile.status === TILE_STATUS.FAILED ? PHOTO_COPY.uploadFailed : tile.status === TILE_STATUS.UPLOADING ? PHOTO_COPY.uploading : PHOTO_COPY.waiting;
  return (
    <div className="space-y-1">
      {tile.preview ? <div className="relative aspect-square overflow-hidden rounded-field"><MediaThumb item={{ kind: "IMAGE", ref: tile.preview, isThumbnail: false, slot: null }} preview={tile.preview} tile /></div> : <div className="aspect-square rounded-field bg-muted" aria-hidden />}
      <p role="status" className={tile.status === TILE_STATUS.FAILED || tile.status === TILE_STATUS.REFUSED ? "text-caption text-destructive" : "text-caption text-muted-foreground"}>{words}</p>
      <div className="flex gap-1">
        {tile.status === TILE_STATUS.FAILED && <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={() => void photos.retry(tile.id)}>{PHOTO_COPY.tryAgain}</Button>}
        {tile.status !== TILE_STATUS.UPLOADING && (
          <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={() => (tile.status === TILE_STATUS.REFUSED ? photos.dismiss(tile.id) : void photos.remove(tile.id))}>{PHOTO_COPY.remove}</Button>
        )}
      </div>
    </div>
  );
}

/**
 * "Photos and a few words" (listing-chat C2): four slots, the notes box, Write it for me and I'll write it myself. A full-height
 * sheet on a phone, a centred dialog from `md:`. It shows what this device just did, so it has no Stale state.
 */
export function PhotoSheet({ open, onOpenChange, photos, panel, notes, onNotes, online, writing, onWrite, onMyself, video, counts }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const items: Item[] = [...photos.landed.map((url): Item => ({ kind: "landed", url })), ...photos.tiles.map((tile): Item => ({ kind: "tile", tile }))];
  const slots = Math.max(SLOTS, items.length);
  const said = sayings(panel, online);
  const long = notes.length >= NOTES_COUNTER_FROM;
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={PHOTO_COPY.title} className="overflow-y-auto">
      <div className="space-y-4 p-4 md:p-0">
        <div className="grid grid-cols-2 gap-3">
          {Array.from({ length: slots }, (_, i) => (
            <Slot key={i} item={items[i]} label={PHOTO_COPY.slots[i] ?? `${i + 1}`} photos={photos} onPick={() => input.current?.click()} />
          ))}
        </div>
        {!photos.full && items.length >= SLOTS && (
          <Button type="button" variant="outline" className="min-h-10" onClick={() => input.current?.click()}>{PHOTO_COPY.addMore}</Button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(event) => {
            const picked = Array.from(event.target.files ?? []);
            event.target.value = "";
            if (picked.length > 0) void photos.add(picked);
          }}
        />
        <VideoLink add={video} counts={counts} onAddPhotos={() => input.current?.click()} />
        <p className="text-small text-muted-foreground">{PHOTO_COPY.autoNote}</p>
        {photos.note && <p className="text-small text-muted-foreground">{photos.note}</p>}
        {photos.saveFailed && <p role="alert" className="text-small text-destructive">{ASSIST_COPY.photosFailed}</p>}
        <div className="space-y-1.5">
          <label htmlFor="chat-notes" className="text-label font-semibold text-foreground">{PHOTO_COPY.tellUs}</label>
          <Textarea id="chat-notes" value={notes} placeholder={ASSIST_COPY.notesPlaceholder} maxLength={NOTES_MAX_CHARS} onChange={(e) => onNotes(e.target.value)} />
          <p className="text-caption text-muted-foreground">{ASSIST_COPY.notesHint}{long ? ` ${ASSIST_COPY.counter(notes.length, NOTES_MAX_CHARS)}` : ""}</p>
        </div>
        {said && <p role="status" className="rounded-field border border-border bg-muted/40 p-3 text-small text-foreground">{said}</p>}
        <div className="flex flex-col gap-2">
          <Button type="button" pending={writing} className="min-h-11" onClick={onWrite}>{writing && <Spinner />}{PHOTO_COPY.writeIt}</Button>
          <Button type="button" variant="ghost" className="min-h-11" onClick={onMyself}>{PHOTO_COPY.myself}</Button>
        </div>
        <p className="text-caption text-muted-foreground">{ASSIST_COPY.provider}</p>
      </div>
    </FormDialog>
  );
}
