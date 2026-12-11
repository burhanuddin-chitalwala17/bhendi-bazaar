"use client";

import { useEffect, useState } from "react";
import { videoStatusApiClient } from "@/components/product/videoStatusApiClient";
import type {
  ProductMediaDto,
  ProductMediaInput,
  ProductMediaRendition,
  ProductMediaState,
  ProductVideoStatusDto,
} from "@server/catalog/media";

export const VIDEO_STATUS_POLL_MS = 10_000;
/** Ten minutes. A transcode takes under one; a video still processing after this is the worker's to answer for. */
export const VIDEO_STATUS_MAX_POLLS = 60;

/**
 * How these hosted videos are doing, asked at once and then every few seconds until none is
 * processing (video-hosting spec R3). The editor cannot learn it from the saved gallery for a
 * row it has not saved, which is how a finished video came to read "processing" for good.
 */
export function useVideoStatuses(url: string | undefined, refs: readonly string[]) {
  const [statuses, setStatuses] = useState<ReadonlyMap<string, ProductVideoStatusDto>>(() => new Map());
  // Joined, so a new array holding the same refs is not a new question.
  const key = [...new Set(refs)].sort().join("\n");

  useEffect(() => {
    if (!url || key === "") return;
    const asked = key.split("\n");
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let polls = 0;

    const ask = async () => {
      // Nobody is looking: wait without spending a poll or a query.
      if (document.visibilityState !== "visible") {
        timer = setTimeout(() => void ask(), VIDEO_STATUS_POLL_MS);
        return;
      }
      polls += 1;
      try {
        const rows = await videoStatusApiClient.statuses(url, asked, controller.signal);
        setStatuses((current) => {
          const next = new Map(current);
          rows.forEach((row) => next.set(row.ref, row));
          return next;
        });
        // A URL the server does not know as this shop's video has nothing more to say.
        if (!rows.some((row) => row.state === "processing")) return;
      } catch {
        if (controller.signal.aborted) return;
        // A failed ask is tried again on the next tick; the row keeps what it showed.
      }
      if (polls < VIDEO_STATUS_MAX_POLLS) timer = setTimeout(() => void ask(), VIDEO_STATUS_POLL_MS);
    };

    void ask();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url, key]);

  return statuses;
}

/** What the editor shows and plays for one hosted video. */
export interface GalleryVideo {
  state: ProductMediaState;
  poster: string | null;
  renditions: ProductMediaRendition[];
  durationMs: number | null;
}

type SavedVideo = Pick<ProductMediaDto, "ref" | "poster" | "state" | "renditions" | "durationMs">;

/**
 * Each hosted video in the gallery as it stands now: the saved gallery's word where the video is
 * finished, the server's live answer otherwise. A photo or a link has no such state (null).
 */
export function useGalleryVideos(
  url: string | undefined,
  media: ReadonlyArray<Pick<ProductMediaInput, "kind" | "ref">>,
  saved: ReadonlyArray<SavedVideo>,
): (item: Pick<ProductMediaInput, "kind" | "ref">) => GalleryVideo | null {
  const savedOf = (ref: string) => saved.find((row) => row.ref === ref);
  const unsettled = media
    .filter((item) => item.kind === "VIDEO")
    .filter((item) => {
      const state = savedOf(item.ref)?.state;
      return state !== "ready" && state !== "failed";
    })
    .map((item) => item.ref);
  const live = useVideoStatuses(url, unsettled);

  return (item) => {
    if (item.kind !== "VIDEO") return null;
    const known = live.get(item.ref) ?? savedOf(item.ref);
    return {
      state: known?.state ?? "processing",
      poster: known?.poster ?? null,
      renditions: known?.renditions ?? [],
      durationMs: known?.durationMs ?? null,
    };
  };
}
