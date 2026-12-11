"use client";

import { useEffect, useState } from "react";
import { videoStatusApiClient } from "@/components/product/videoStatusApiClient";
import type { ProductVideoStatusDto } from "@server/catalog/media";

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
