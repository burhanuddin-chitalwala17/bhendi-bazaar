"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import NextImage from "next/image";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ZoomableImage } from "@/components/shared/zoomable-image";
import { VideoPlayer } from "@/components/product/video-player";
import { YouTubeEmbed } from "@/components/product/youtube-embed";
import { YouTubePoster } from "@/components/product/youtube-poster";
import { useHorizontalSwipe } from "@/hooks/core/useHorizontalSwipe";
import { useMediaViewer } from "@/hooks/core/useMediaViewer";
import type { ProductMediaDto, ProductMediaRendition } from "@server/catalog/media";
import { MEDIA_VIEWER_SHARED_COPY as COPY } from "./shared-copy";

/** A neighbour peek and a strip thumbnail are both small, so one slot covers the two (ADR-0026). */
const THUMB_SIZES = "64px";
/** The current slide: the phone's width, and at most the viewer's own frame after that. */
const SLIDE_SIZES = "(min-width: 1024px) 70vw, 100vw";

/** One thing the viewer can show, whichever surface it came from. */
export interface ViewerItem {
  /** Stable across renders: what a failed picture and a strip button are keyed by. */
  id: string;
  kind: "IMAGE" | "VIDEO" | "YOUTUBE";
  /** The photograph's URL, or the YouTube video's id. Unused for a hosted video. */
  src: string;
  poster: string | null;
  renditions: ProductMediaRendition[];
  durationMs: number | null;
  /** A hosted video's progress; null for anything else. */
  state: "processing" | "ready" | "failed" | null;
  failureReason: string | null;
}

/** A product's gallery item as the viewer shows it: the storefront's own, or the editor's with its live video state. */
export function productViewerItem(
  item: Pick<ProductMediaDto, "kind" | "ref"> & Partial<Pick<ProductMediaDto, "poster" | "renditions" | "durationMs" | "state">>,
): ViewerItem {
  return {
    // A ref appears once in a gallery, so it is the item's identity there.
    id: item.ref,
    kind: item.kind,
    src: item.ref,
    poster: item.poster ?? null,
    renditions: item.renditions ?? [],
    durationMs: item.durationMs ?? null,
    // A video nobody has an answer for yet is on its way, not broken.
    state: item.kind === "VIDEO" ? (item.state ?? "processing") : null,
    failureReason: null,
  };
}

/** A photograph that is only ever a photograph, such as a review's. */
export function photoViewerItem(src: string): ViewerItem {
  return productViewerItem({ kind: "IMAGE", ref: src });
}

interface MediaViewerProps {
  items: ViewerItem[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  /** Each slide's name, for its alt text and the dialog's title. */
  itemLabel: (position: number, total: number) => string;
  /** What the counter counts against when the list is paged; the list's length otherwise. */
  total?: number;
  /** Round from the last item to the first. A paged list does not, and says so instead. */
  wrap?: boolean;
  onPastEnd?: () => void;
  /** What a surface adds: an action left of the counter, a row under the strip, a mark at its end. */
  headerStart?: ReactNode;
  footer?: ReactNode;
  stripEnd?: ReactNode;
  /** The product or page this is, for a player's label. */
  title: string;
  /** What an unplayable video says, where a surface speaks to someone else: a buyer is not told how it is processed. */
  videoCopy?: VideoCopy;
}

interface VideoCopy {
  processingTitle: string;
  processingHint?: string;
  /** For a video that failed with no reason to give. */
  failed: string;
}

const DEFAULT_VIDEO_COPY: VideoCopy = {
  processingTitle: COPY.processingTitle,
  processingHint: COPY.processingHint,
  failed: COPY.failedVideoNoReason,
};

/**
 * The one full-screen viewer (ADR-0040 Decision 2): photographs to zoom, hosted videos to play,
 * YouTube links to watch, swiped or arrowed through with a strip of thumbnails. Only the current
 * slide mounts a player, so nothing loads or plays out of view. The Library, the product editor,
 * the product page and reviews all open this one; what differs is passed in, not forked.
 */
export function MediaViewer({
  items,
  index,
  onIndexChange,
  onClose,
  itemLabel,
  total = items.length,
  wrap = true,
  onPastEnd,
  headerStart,
  footer,
  stripEnd,
  title,
  videoCopy = DEFAULT_VIDEO_COPY,
}: MediaViewerProps) {
  const { next, previous, go, hasFailed, markFailed, retry } = useMediaViewer({
    count: items.length,
    index,
    onIndexChange,
    wrap,
    onPastEnd,
  });
  // A video's own controls are not a swipe, so the player stops the touch before it reaches here.
  const swipe = useHorizontalSwipe({ onNext: next, onPrevious: previous });

  const activeThumb = useRef<HTMLButtonElement>(null);
  // The strip follows the slide, so the current thumbnail is never off-screen.
  useEffect(() => {
    activeThumb.current?.scrollIntoView?.({ inline: "center", block: "nearest" });
  }, [index]);

  const current = items[index];
  // The list shrank under the index: close, rather than a dead overlay.
  useEffect(() => {
    if (!current) onClose();
  }, [current, onClose]);
  if (!current) return null;

  const position = index + 1;
  const alt = itemLabel(position, total);
  const prevItem = wrap && index === 0 ? items[items.length - 1] : items[index - 1];
  const nextItem = wrap && index === items.length - 1 ? items[0] : items[index + 1];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="fixed inset-0 top-0 left-0 z-50 h-auto max-h-none w-auto max-w-none translate-x-0 translate-y-0 flex flex-col gap-0 overflow-hidden rounded-none border-0 bg-scrim/90 p-0 shadow-none sm:max-w-none"
      >
        <DialogTitle className="sr-only">{alt}</DialogTitle>

        <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          {/* Holds the counter centred whether or not a surface adds an action on the left. */}
          <div className="size-10">{headerStart}</div>
          <p className="text-small text-hero-foreground">{COPY.counter(position, total)}</p>
          <Button
            type="button"
            variant="ghost"
            shape="icon"
            size="lg"
            onClick={onClose}
            className="rounded-full border border-primary/30 bg-scrim/80 text-hero-foreground hover:bg-hero/90"
            aria-label={COPY.close}
          >
            <Icon name="close" size="md" />
          </Button>
        </div>

        <div className="relative flex min-h-0 flex-1 items-stretch">
          {/* The neighbours, as a peek: enough to say there is more that way, at no cost but a thumbnail. */}
          {items.length > 1 && <Peek item={prevItem} side="left" />}
          {items.length > 1 && <Peek item={nextItem} side="right" />}

          <div className="min-w-0 flex-1 px-8 py-3 lg:px-24">
            {hasFailed(current.id) ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 rounded-card bg-muted/20 p-6 text-center">
                <Icon name="no-photo" size="xl" tone="muted" />
                <p className="text-small text-hero-foreground">{COPY.imageFailed}</p>
                <Button type="button" variant="outline" onClick={() => retry(current.id)}>
                  {COPY.tryAgain}
                </Button>
              </div>
            ) : (
              <Slide
                item={current}
                alt={alt}
                title={title}
                videoCopy={videoCopy}
                swipe={swipe}
                onNext={next}
                onPrevious={previous}
                onFailed={() => markFailed(current.id)}
              />
            )}
          </div>

          {/* Arrows from md: a phone swipes (ADR-0050). */}
          {items.length > 1 && <ViewerArrow side="left" onClick={previous} />}
          {items.length > 1 && <ViewerArrow side="right" onClick={next} />}
        </div>

        <div className="flex shrink-0 flex-col gap-2 px-3 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {items.length > 1 && (
            // Centred by margin, not justify-center: a centred track that overflows cannot scroll to its start.
            <div className="overflow-x-auto">
              <div className="mx-auto flex w-max gap-1.5">
                {items.map((item, at) => (
                  <Button
                    key={item.id}
                    ref={at === index ? activeThumb : undefined}
                    type="button"
                    variant="ghost"
                    onClick={() => go(at)}
                    aria-current={at === index}
                    aria-label={COPY.thumbnail(at + 1)}
                    className={`relative h-auto w-10 shrink-0 overflow-hidden rounded-field border p-0 aspect-square sm:w-12 ${
                      at === index ? "border-primary ring-2 ring-ring/30" : "border-border/70 opacity-70 hover:opacity-100"
                    }`}
                  >
                    <Thumb item={item} />
                  </Button>
                ))}
                {stripEnd}
              </div>
            </div>
          )}
          {footer}
          <p className="hidden text-center text-caption text-hero-foreground/70 lg:block">{COPY.hint}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type SwipeHandlers = ReturnType<typeof useHorizontalSwipe>;

/** The current item by kind. Nothing here is mounted for a slide out of view. */
function Slide({
  item,
  alt,
  title,
  videoCopy,
  swipe,
  onNext,
  onPrevious,
  onFailed,
}: {
  item: ViewerItem;
  alt: string;
  title: string;
  videoCopy: VideoCopy;
  swipe: SwipeHandlers;
  onNext: () => void;
  onPrevious: () => void;
  onFailed: () => void;
}) {
  if (item.kind === "IMAGE") return <PhotoSlide item={item} alt={alt} onNext={onNext} onPrevious={onPrevious} onFailed={onFailed} />;
  if (item.kind === "YOUTUBE") {
    return (
      <div className="flex h-full items-center" {...swipe}>
        <div className="relative aspect-video w-full overflow-hidden rounded-card bg-scrim">
          <YouTubeEmbed ref_={item.src} description={null} productName={title} />
        </div>
      </div>
    );
  }
  const playable = item.state === "ready" && item.renditions.length > 0;
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3" {...swipe}>
      <div className="relative aspect-video w-full overflow-hidden rounded-card bg-muted/20">
        {playable ? (
          <VideoPlayer poster={item.poster} renditions={item.renditions} durationMs={item.durationMs} title={title} sizes={SLIDE_SIZES} />
        ) : (
          <>
            {item.poster && <NextImage src={item.poster} alt="" fill sizes={SLIDE_SIZES} className="object-contain" />}
            <span className="absolute inset-0 flex items-center justify-center bg-scrim/40 text-hero-foreground">
              <Icon name="video" size="xl" />
            </span>
          </>
        )}
      </div>
      {/* Why it is not playing, in the viewer's words. */}
      {!playable && item.state === "failed" && (
        <p className="text-center text-small text-destructive">
          {item.failureReason ? COPY.failedVideo(item.failureReason) : videoCopy.failed}
        </p>
      )}
      {!playable && item.state !== "failed" && (
        <div className="text-center text-hero-foreground">
          <p className="text-small font-medium">{videoCopy.processingTitle}</p>
          {videoCopy.processingHint && <p className="text-caption text-hero-foreground/70">{videoCopy.processingHint}</p>}
        </div>
      )}
    </div>
  );
}

/** A photograph, with its own thumbnail enlarged under it until the full image arrives. */
function PhotoSlide({
  item,
  alt,
  onNext,
  onPrevious,
  onFailed,
}: {
  item: ViewerItem;
  alt: string;
  onNext: () => void;
  onPrevious: () => void;
  onFailed: () => void;
}) {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  return (
    <div className="relative h-full">
      {loadedSrc !== item.src && (
        <span aria-hidden data-testid="slide-placeholder" className="absolute inset-0">
          <NextImage src={item.src} alt="" fill sizes={THUMB_SIZES} className="object-contain blur-sm" />
        </span>
      )}
      {/* Swipe and zoom are the same finger, so the stage decides which this was. */}
      <ZoomableImage
        src={item.src}
        alt={alt}
        onSwipeNext={onNext}
        onSwipePrevious={onPrevious}
        onLoad={() => setLoadedSrc(item.src)}
        onError={onFailed}
      />
    </div>
  );
}

function Peek({ item, side }: { item: ViewerItem | undefined; side: "left" | "right" }) {
  if (!item) return null;
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 overflow-hidden rounded-field opacity-60 ${
        side === "left" ? "left-0" : "right-0"
      } h-24 w-7 lg:h-40 lg:w-16`}
    >
      <Thumb item={item} />
    </span>
  );
}

/** A thumbnail of any kind: the photograph, the video's poster, or the YouTube link's. */
function Thumb({ item }: { item: ViewerItem }) {
  if (item.kind === "YOUTUBE") return <YouTubePoster ref_={item.src} sizes={THUMB_SIZES} />;
  const src = item.kind === "VIDEO" ? item.poster : item.src;
  if (!src) {
    return (
      <span className="absolute inset-0 flex items-center justify-center bg-muted/30 text-hero-foreground">
        <Icon name="video" size="sm" />
      </span>
    );
  }
  return <NextImage src={src} alt="" fill sizes={THUMB_SIZES} className="object-cover" />;
}

function ViewerArrow({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      shape="icon"
      size="lg"
      onClick={onClick}
      aria-label={side === "left" ? COPY.previous : COPY.next}
      className={`absolute top-1/2 hidden -translate-y-1/2 rounded-full border border-primary/30 bg-scrim/80 text-hero-foreground hover:bg-hero/90 md:flex ${
        side === "left" ? "left-2" : "right-2"
      }`}
    >
      <Icon name={side === "left" ? "previous" : "next"} size="md" />
    </Button>
  );
}
