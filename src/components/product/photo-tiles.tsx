"use client";

import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Spinner } from "@/components/ui/spinner";
import { ResponsivePicker } from "@/components/shared/overlays/responsive-picker";
import type { ProductMediaInput, ProductMediaState } from "@server/catalog/media";
import { cn } from "@/lib/utils";
import { MEDIA_COPY } from "./media-copy";

/** The three places a photograph can come from (owner, 2026-12-19); each drives a control the editor already had. */
export type PhotoSource = "camera" | "device" | "library";

const TILE = "relative aspect-square w-full overflow-hidden rounded-card";
/** The words and numbers that sit on a photograph, on the ground the contrast gate checks. */
const ON_PHOTO = "rounded-full bg-photo-scrim px-2 py-0.5 text-caption text-on-photo";

interface SourceTileProps {
  /** What the tile is called on screen: "Front", "Add more". */
  name: string;
  /** The accessible name and the menu's title; "Add front". Swapped for the progress text while uploading. */
  label: string;
  hint?: string;
  /** Said in the menu on a phone, where the sheet has room for it. */
  description?: string;
  visual: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChoose: (source: PhotoSource) => void;
  canUseLibrary: boolean;
  /** "Uploading 1/3…" while this tile's own upload runs; the tile stays tappable and says to wait. */
  busyText?: string | null;
  /** The section was left with no photograph (the red state). */
  required?: boolean;
  accent?: boolean;
}

/**
 * An empty tile, or the "Add more" tile: tapping it opens a small menu of sources, and whatever
 * is chosen lands on this tile (a slot fills; "Add more" adds one more).
 */
export function SourceTile({ name, label, hint, description, visual, open, onOpenChange, onChoose, canUseLibrary, busyText = null, required = false, accent = false }: SourceTileProps) {
  const sources: Array<{ source: PhotoSource; icon: "camera" | "upload" | "photos"; text: string }> = [
    { source: "camera", icon: "camera", text: MEDIA_COPY.tiles.takePhoto },
    { source: "device", icon: "upload", text: MEDIA_COPY.tiles.chooseDevice },
    ...(canUseLibrary ? [{ source: "library" as const, icon: "photos" as const, text: MEDIA_COPY.tiles.fromLibrary }] : []),
  ];
  return (
    <ResponsivePicker
      open={open}
      onOpenChange={onOpenChange}
      title={label}
      description={description}
      className="w-64"
      trigger={
        // A tap while uploading says to wait instead of opening, which `pending` would swallow, so the spinner is drawn here.
        <Button
          type="button"
          variant="outline"
          aria-label={busyText ?? label}
          aria-busy={busyText ? true : undefined}
          className={cn(
            "aspect-square h-auto w-full flex-col gap-1 whitespace-normal rounded-card border-dashed p-2 text-center",
            accent && "text-primary",
            required && "border-destructive bg-destructive/5",
          )}
        >
          {busyText ? <Spinner /> : visual}
          <span className="text-small font-medium">{busyText ?? name}</span>
          {hint && !busyText && <span className="line-clamp-2 text-caption font-normal text-muted-foreground">{hint}</span>}
        </Button>
      }
    >
      <div className="flex flex-col gap-1">
        {sources.map(({ source, icon, text }) => (
          <Button key={source} type="button" variant="ghost" size="lg" className="h-auto justify-start whitespace-normal py-3" onClick={() => onChoose(source)}>
            <Icon name={icon} /> {text}
          </Button>
        ))}
      </div>
    </ResponsivePicker>
  );
}

interface FilledTileProps {
  item: ProductMediaInput;
  /** The chip on the photograph: "Front", "Extra photo", "Video". */
  name: string;
  /** For assistive technology: "front", "extra photo 2". */
  label: string;
  /** MediaThumb, which owns the local-preview logic and fills the tile. */
  thumb: ReactNode;
  /** A hosted video's readiness; null for a photograph or a link. */
  status?: ProductMediaState | null;
  onMakeCover: () => void;
  /** The "more" sheet's content. */
  details: ReactNode;
}

/**
 * A photograph, video or link on its tile. The cover is badged, any other photograph offers "Make
 * cover", and everything else (describe, improve, move, remove) is behind the tile's "more".
 */
export function FilledTile({ item, name, label, thumb, status = null, onMakeCover, details }: FilledTileProps) {
  const [open, setOpen] = useState(false);
  const isPhoto = item.kind === "IMAGE";
  const isCover = isPhoto && item.isThumbnail;
  return (
    <div role="group" aria-label={label} className={cn(TILE, "border border-border bg-muted")}>
      {thumb}
      {isCover && <Badge className="absolute left-2 top-2">{MEDIA_COPY.rows.cover}</Badge>}
      {/* A hosted video says where it is (spec R3, R7): a badge on the tile, never a modal. */}
      {status === "processing" && <Badge variant="outline" className="absolute left-2 top-2 bg-background">{MEDIA_COPY.rows.processing}</Badge>}
      {status === "failed" && <Badge variant="destructive" className="absolute left-2 top-2">{MEDIA_COPY.rows.failed}</Badge>}
      {/* Only a photograph can be the cover: the control is absent on a video rather than present and refused. */}
      {isPhoto && !isCover && (
        <Button type="button" variant="outline" size="sm" className="absolute right-2 top-2" onClick={onMakeCover}>
          {MEDIA_COPY.tiles.makeCover}
        </Button>
      )}
      <span className={cn(ON_PHOTO, "pointer-events-none absolute bottom-2 left-2 max-w-[60%] truncate")}>{name}</span>
      <ResponsivePicker
        open={open}
        onOpenChange={setOpen}
        title={MEDIA_COPY.tiles.moreFor(label)}
        className="w-72"
        trigger={
          <Button type="button" variant="outline" shape="icon" size="sm" className="absolute bottom-2 right-2" aria-label={MEDIA_COPY.tiles.moreFor(label)}>
            <Icon name="more" />
          </Button>
        }
      >
        {details}
      </ResponsivePicker>
    </div>
  );
}
