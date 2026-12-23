"use client";

import { useCallback, useState } from "react";
import { MAX_MEDIA_PER_PRODUCT } from "@server/catalog/media";
import type { VideoReadDTO } from "@server/content/video/video.types";
import { VIDEO_FAILURE, VIDEO_SEEN } from "@server/content/video/video.constants";
import type { VideoUseBody } from "./videoApiClient";

/** The words are at most this long, as the use's schema says (voice-input Q12). */
export const FOUND_WORDS_MAX = 2_000;

/** What D5 has to say about a read (ux.md D5 First use, Empty, Partial). Pure, so the rules are tested alone. */
export const FOUND = { FULL: "full", EMPTY: "empty", NO_WORDS: "no_words", NO_FRAMES: "no_frames" } as const;
export type FoundKind = (typeof FOUND)[keyof typeof FOUND];

export function foundKindOf(read: Pick<VideoReadDTO, "failure" | "frames" | "text" | "seen">): FoundKind {
  const words = (read.text ?? "").trim() !== "";
  const frames = read.frames.length > 0;
  if (!frames && !words) return FOUND.EMPTY;
  // A read that saw nothing clear and heard nothing is the job's own `nothing`, whatever frames it kept.
  if (read.failure === VIDEO_FAILURE.TOO_DARK || read.failure === VIDEO_FAILURE.NOTHING_SHOWN) return FOUND.EMPTY;
  if (!words) return FOUND.NO_WORDS;
  if (!frames || read.seen !== VIDEO_SEEN.CLEAR) return frames ? FOUND.FULL : FOUND.NO_FRAMES;
  return FOUND.FULL;
}

/**
 * What the shop has ticked and corrected on "What we found" (video-input D5): the frames in the order ticked, never more than the
 * gallery has room for, and the words as corrected. State only; `WhatWeFound` renders it and `useUseVideo` sends it.
 */
export function useVideoRead(read: VideoReadDTO, galleryCount: number, max: number = MAX_MEDIA_PER_PRODUCT) {
  const [ticked, setTicked] = useState<number[]>([]);
  const [text, setText] = useState(read.text ?? "");
  const [over, setOver] = useState(false);

  const toggle = useCallback(
    (n: number) => {
      if (ticked.includes(n)) {
        setTicked((now) => now.filter((x) => x !== n));
        setOver(false);
      } else if (galleryCount + ticked.length >= max) setOver(true);
      else {
        setTicked((now) => [...now, n]);
        setOver(false);
      }
    },
    [ticked, galleryCount, max],
  );

  /** What Write it for me sends: the frame numbers in order ticked, and the words (null when there are none). */
  const body = (notes: string): VideoUseBody => ({ frames: ticked, text: text.trim() === "" ? null : text, notes });
  return { ticked, text, setText, over, max, toggle, body, kind: foundKindOf(read) };
}
export type VideoReadState = ReturnType<typeof useVideoRead>;
