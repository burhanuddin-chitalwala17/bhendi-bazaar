"use client";

import { useEffect } from "react";
import NextImage from "next/image";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ZoomableImage } from "@/components/shared/zoomable-image";
import { VideoPlayer } from "@/components/product/video-player";
import { YouTubeEmbed } from "@/components/product/youtube-embed";
import { YouTubePoster } from "@/components/product/youtube-poster";
import { useHorizontalSwipe } from "@/hooks/core/useHorizontalSwipe";
import type { GalleryVideo } from "@/hooks/product/useVideoStatuses";
import type { MediaKind } from "@server/catalog/media";
import { GALLERY_VIEWER_COPY } from "./media-copy";

/** One gallery item as the full view shows it; `video` is set for a hosted video only. */
export interface GalleryViewerItem {
  kind: MediaKind;
  ref: string;
  video: GalleryVideo | null;
}

interface GalleryViewerProps {
  items: GalleryViewerItem[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  /** The product's name, for the slides' alt text and the player's label. */
  title: string;
}

/** The slide box is at most max-w-4xl (56rem) wide. */
const SLIDE_SIZES = "(min-width: 1024px) 56rem, 100vw";
const THUMB_SIZES = "48px";

/**
 * The product editor's full view: every gallery item in gallery order — a photo to zoom, a hosted
 * video to play, a YouTube link to watch — swiped or arrowed through. The storefront's lightbox
 * stays photos-only; this one is the editor's, where checking the video is the point.
 */
export function GalleryViewer({ items, index, onIndexChange, onClose, title }: GalleryViewerProps) {
  const count = items.length;
  const next = () => onIndexChange((index + 1) % count);
  const previous = () => onIndexChange((index - 1 + count) % count);
  // A video's own controls stop their touches, so a swipe here never fights the player.
  const swipe = useHorizontalSwipe({ onNext: next, onPrevious: previous, enabled: count > 1 });

  // Re-subscribed each render so the handlers never close over a stale index.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // On a playing video the arrows seek; they must not also change the slide.
      if (event.target instanceof HTMLMediaElement) return;
      if (event.key === "ArrowLeft") previous();
      if (event.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const current = items[index];
  if (!current) return null;
  const label = GALLERY_VIEWER_COPY.title(index + 1, count);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="fixed inset-0 top-0 left-0 z-50 h-auto max-h-none w-auto max-w-none translate-x-0 translate-y-0 flex flex-col gap-0 overflow-hidden rounded-none border-0 bg-scrim/90 p-0 shadow-none sm:max-w-none"
      >
        <DialogTitle className="sr-only">{`${title} — ${label}`}</DialogTitle>

        <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <p className="text-small text-hero-foreground">{label}</p>
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              shape="icon"
              size="lg"
              className="rounded-full border border-primary/30 bg-scrim/80 text-hero-foreground hover:bg-hero/90"
              aria-label={GALLERY_VIEWER_COPY.close}
            >
              <Icon name="close" size="md" />
            </Button>
          </DialogClose>
        </div>

        <div className="relative min-h-0 flex-1 px-4 py-4 sm:px-14">
          {current.kind === "IMAGE" ? (
            <ZoomableImage src={current.ref} alt={`${title} — ${label}`} onSwipeNext={next} onSwipePrevious={previous} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3" {...swipe}>
              <Slide item={current} title={title} />
            </div>
          )}
          {count > 1 && (
            <>
              <Arrow side="left" onClick={previous} />
              <Arrow side="right" onClick={next} />
            </>
          )}
        </div>

        {count > 1 && (
          <div className="flex shrink-0 gap-1.5 overflow-x-auto px-3 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] justify-start sm:justify-center">
            {items.map((item, position) => (
              <Button
                key={`${item.kind}-${item.ref}`}
                type="button"
                variant="ghost"
                onClick={() => onIndexChange(position)}
                aria-label={GALLERY_VIEWER_COPY.thumbnail(position + 1)}
                aria-current={position === index}
                className={`relative size-12 shrink-0 overflow-hidden rounded-field border p-0 ${
                  position === index ? "border-primary ring-2 ring-ring/30" : "border-border/70 opacity-70"
                }`}
              >
                <Thumb item={item} />
              </Button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** A hosted video plays once the worker is done; until then its poster and why it is waiting. */
function Slide({ item, title }: { item: GalleryViewerItem; title: string }) {
  if (item.kind === "YOUTUBE") {
    return (
      <div className="relative aspect-video w-full max-w-4xl overflow-hidden rounded-card bg-scrim">
        <YouTubeEmbed ref_={item.ref} description={null} productName={title} />
      </div>
    );
  }
  const video = item.video;
  const playable = video?.state === "ready" && video.renditions.length > 0;
  return (
    <>
      <div className="relative aspect-video w-full max-w-4xl overflow-hidden rounded-card bg-muted/20">
        {playable ? (
          <VideoPlayer
            poster={video.poster}
            renditions={video.renditions}
            durationMs={video.durationMs}
            title={title}
            sizes={SLIDE_SIZES}
          />
        ) : (
          <>
            {video?.poster && <NextImage src={video.poster} alt="" fill sizes={SLIDE_SIZES} className="object-contain" />}
            <span className="absolute inset-0 flex items-center justify-center bg-scrim/40 text-hero-foreground">
              <Icon name="video" size="xl" />
            </span>
          </>
        )}
      </div>
      {!playable && video?.state === "failed" && (
        <p className="text-center text-small text-destructive">{GALLERY_VIEWER_COPY.failed}</p>
      )}
      {!playable && video?.state !== "failed" && (
        <div className="text-center text-hero-foreground">
          <p className="text-small font-medium">{GALLERY_VIEWER_COPY.processingTitle}</p>
          <p className="text-caption text-hero-foreground/70">{GALLERY_VIEWER_COPY.processingHint}</p>
        </div>
      )}
    </>
  );
}

function Thumb({ item }: { item: GalleryViewerItem }) {
  if (item.kind === "YOUTUBE") return <YouTubePoster ref_={item.ref} sizes={THUMB_SIZES} />;
  const src = item.kind === "VIDEO" ? item.video?.poster : item.ref;
  if (!src) {
    return (
      <span className="absolute inset-0 flex items-center justify-center bg-muted/30 text-hero-foreground">
        <Icon name="video" size="sm" />
      </span>
    );
  }
  return <NextImage src={src} alt="" fill sizes={THUMB_SIZES} className="object-cover" />;
}

function Arrow({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      shape="icon"
      size="lg"
      onClick={onClick}
      aria-label={side === "left" ? GALLERY_VIEWER_COPY.previous : GALLERY_VIEWER_COPY.next}
      className={`absolute top-1/2 hidden -translate-y-1/2 rounded-full border border-primary/30 bg-scrim/80 text-hero-foreground hover:bg-hero/90 md:flex ${
        side === "left" ? "left-2" : "right-2"
      }`}
    >
      <Icon name={side === "left" ? "previous" : "next"} size="md" />
    </Button>
  );
}
