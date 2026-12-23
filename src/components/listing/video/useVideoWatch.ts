"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { VIDEO_READ_STATE } from "@server/content/video/video.constants";
import type { VideoReadDTO } from "@server/content/video/video.types";
import { videoApiClient } from "./videoApiClient";

/** Five seconds a look for the first two minutes, then every fifteen; past 15 minutes the line says it is slow (ux.md D4 Stale). */
export const WATCH_FAST_MS = 5_000;
export const WATCH_SLOW_MS = 15_000;
export const WATCH_FAST_LOOKS = 24;
export const WATCH_SLOW_AFTER_MS = 15 * 60_000;
/** A shown video's copy into the draft is looked for this many times after the read is done (D7): the poll adopts the version it moves. */
export const WATCH_SHOWN_LOOKS = 40;

export const WATCH = { NONE: "none", WATCHING: "watching", READY: "ready", COULD_NOT_READ: "could_not_read", UNUSABLE: "unusable", EXPIRED: "expired" } as const;
export type WatchKind = (typeof WATCH)[keyof typeof WATCH];

export interface Watched {
  kind: WatchKind;
  readId: string | null;
  slow: boolean;
  read: VideoReadDTO | null;
  /** The first look has been answered. */
  looked?: boolean;
}
const NOTHING: Watched = { kind: WATCH.NONE, readId: null, slow: false, read: null };

/** What a read's state means for the line under the slots (D4). A read waiting for its upload belongs to the phone that sends it. */
export function watchedOf(read: VideoReadDTO | null, slow: boolean): Watched {
  if (!read || read.used) return NOTHING;
  // Opened days later: what was found has gone (ux.md D5 Stale). Only a read that was done has such a line.
  if (read.expired) return { kind: WATCH.EXPIRED, readId: read.id, slow: false, read };
  switch (read.state) {
    case VIDEO_READ_STATE.QUEUED:
    case VIDEO_READ_STATE.READING:
      return { kind: WATCH.WATCHING, readId: read.id, slow, read };
    case VIDEO_READ_STATE.DONE:
      return { kind: WATCH.READY, readId: read.id, slow: false, read };
    case VIDEO_READ_STATE.FAILED_PASSING:
      return { kind: WATCH.COULD_NOT_READ, readId: read.id, slow: false, read };
    case VIDEO_READ_STATE.FAILED_FINAL:
      return { kind: WATCH.UNUSABLE, readId: read.id, slow: false, read };
    default:
      return NOTHING;
  }
}

interface Options {
  orgId: string;
  team: boolean;
  productId: string | null;
  online: boolean;
  /** For a read this phone has just finished sending: look now and keep looking. */
  kick: number;
  /** For a test's clock. */
  pollMs?: { fast: number; slow: number };
  now?: () => number;
}

/**
 * Asks after the product's newest read (D4): when the page opens on a product, and every few seconds while it is waiting to be
 * read. It shows the state only; the words and the frames are D5's, the next unit's. A failed look is no line at all.
 */
export function useVideoWatch({ orgId, team, productId, online, kick, pollMs, now = Date.now }: Options) {
  const [watched, setWatched] = useState<Watched>(NOTHING);
  const startedAt = useRef<number | null>(null);
  const clock = useRef(now);
  clock.current = now;

  useEffect(() => {
    if (!productId || !online) return;
    // A new send makes the last look stale until the next one answers.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWatched((now) => ({ ...now, looked: false }));
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const { fast, slow: slowMs } = pollMs ?? { fast: WATCH_FAST_MS, slow: WATCH_SLOW_MS };
    const look = async (looks: number) => {
      let read: VideoReadDTO | null = null;
      try {
        read = await videoApiClient.latest(orgId, productId, team, controller.signal);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 404) read = null;
        else return void (timer = setTimeout(() => void look(looks + 1), slowMs));
      }
      if (controller.signal.aborted) return;
      if (read && (read.state === VIDEO_READ_STATE.QUEUED || read.state === VIDEO_READ_STATE.READING)) startedAt.current ??= clock.current();
      else startedAt.current = null;
      const slow = startedAt.current !== null && clock.current() - startedAt.current >= WATCH_SLOW_AFTER_MS;
      const next = watchedOf(read, slow);
      setWatched({ ...next, looked: true });
      // Only a read that has yet to answer is worth asking after again; a waiting upload is the sender's own business.
      // The job's own gallery append of a shown video follows the read: keep looking until the draft's gallery holds it, so the version is adopted.
      const shownPending = !!read && read.state === VIDEO_READ_STATE.DONE && read.showToBuyers && !read.used && !!read.gallery && !read.gallery.media.some((item) => item.kind === "VIDEO") && looks < WATCH_SHOWN_LOOKS;
      const waiting = shownPending || read && (read.state === VIDEO_READ_STATE.QUEUED || read.state === VIDEO_READ_STATE.READING || (kick > 0 && read.state === VIDEO_READ_STATE.WAITING_UPLOAD));
      if (waiting) timer = setTimeout(() => void look(looks + 1), looks < WATCH_FAST_LOOKS ? fast : slowMs);
    };
    void look(0);
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a look is made per product, connection and finished send
  }, [orgId, team, productId, online, kick]);

  const clear = useCallback(() => setWatched(NOTHING), []);
  return { watched, clear };
}
export type VideoWatch = ReturnType<typeof useVideoWatch>;
