"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { MediaViewer, type ViewerItem } from "@/components/shared/media-viewer";
import { MediaDownloadButton } from "@/components/org/media-download-button";
import type { MediaAssetDto } from "@server/catalog/media-library.types";
import { MEDIA_VIEWER_COPY } from "./media-library-copy";

/** How close to the end of what is loaded the next page is asked for (viewer trd D9). */
const PREFETCH_SLACK = 2;

interface LibraryViewerProps {
  orgId: string;
  /** The grid's list, in the grid's order under the filters in force (Q4). */
  assets: MediaAssetDto[];
  /** How many the library holds under those filters — what the counter counts against. */
  total: number;
  index: number;
  onIndexChange: (index: number) => void;
  onMore: () => void;
  done: boolean;
  loading: boolean;
  onClose: () => void;
  /** Hands the item being shown to the grid's side sheet (ux viewer ⓘ). */
  onDetails: (asset: MediaAssetDto) => void;
}

/** A library record as the shared viewer shows it. A retired or pending video reads as processing, as it always did. */
export function libraryViewerItem(asset: MediaAssetDto): ViewerItem {
  return {
    id: asset.id,
    kind: asset.kind === "VIDEO_EMBED" ? "YOUTUBE" : asset.kind,
    src: asset.ref,
    poster: asset.poster,
    renditions: asset.renditions,
    durationMs: asset.durationMs,
    state: asset.kind !== "VIDEO" ? null : asset.state === "READY" ? "ready" : asset.state === "FAILED" ? "failed" : "processing",
    failureReason: asset.failureReason,
  };
}

/**
 * One library item, full screen, and the rest of the library a swipe away (viewer spec R1–R6):
 * the shared viewer, with what only the Library has — details, download, and the next page asked
 * for before the end (trd D9). The list is the grid's own; this holds only where in it the shop is.
 */
export function LibraryViewer({
  orgId,
  assets,
  total,
  index,
  onIndexChange,
  onMore,
  done,
  loading,
  onClose,
  onDetails,
}: LibraryViewerProps) {
  // Near the end of what is loaded, bring the next page in, so a swipe never stops (spec R3).
  useEffect(() => {
    if (!done && index >= assets.length - PREFETCH_SLACK) onMore();
  }, [done, index, assets.length, onMore]);

  const current = assets[index];

  return (
    <MediaViewer
      items={assets.map(libraryViewerItem)}
      index={index}
      onIndexChange={onIndexChange}
      onClose={onClose}
      itemLabel={MEDIA_VIEWER_COPY.slideAlt}
      total={total}
      wrap={false}
      // Not done means the next page is already on its way: it is not the last one yet (ux Last item).
      onPastEnd={() => done && toast(MEDIA_VIEWER_COPY.lastOne)}
      title={MEDIA_VIEWER_COPY.slideAlt(index + 1, total)}
      headerStart={
        current && (
          <Button
            type="button"
            variant="ghost"
            shape="icon"
            size="lg"
            onClick={() => onDetails(current)}
            className="rounded-full border border-primary/30 bg-scrim/80 text-hero-foreground hover:bg-hero/90"
            aria-label={MEDIA_VIEWER_COPY.details}
          >
            <Icon name="info" size="md" />
          </Button>
        )
      }
      // The next page on its way: the strip says so rather than ending without warning.
      stripEnd={
        loading && (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center sm:h-12 sm:w-12">
            <Spinner />
          </span>
        )
      }
      footer={
        current && (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
            <MediaDownloadButton orgId={orgId} asset={current} />
          </div>
        )
      }
    />
  );
}
