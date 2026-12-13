"use client";

import { useEffect, useState } from "react";

interface Options {
  count: number;
  index: number;
  onIndexChange: (index: number) => void;
  /** Round from the last item to the first and back; otherwise stay put at either end. */
  wrap: boolean;
  /** Next was asked for on the last item and there is nowhere to go (no wrap). */
  onPastEnd?: () => void;
}

/**
 * Where a full-screen viewer is in its list and what moving does: next, previous, a jump, the
 * arrow keys, and the pictures that would not load (each retried on its own). The list itself
 * stays its caller's.
 */
export function useMediaViewer({ count, index, onIndexChange, wrap, onPastEnd }: Options) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());

  const next = () => {
    if (index < count - 1) onIndexChange(index + 1);
    else if (wrap && count > 1) onIndexChange(0);
    else onPastEnd?.();
  };

  const previous = () => {
    if (index > 0) onIndexChange(index - 1);
    else if (wrap && count > 1) onIndexChange(count - 1);
  };

  const go = (to: number) => {
    if (to >= 0 && to < count) onIndexChange(to);
  };

  // Re-subscribes each render so the handlers never close over a stale index.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A focused player owns its arrow keys — they seek; changing the slide would unmount it.
      if (event.target instanceof Element && event.target.closest("video")) return;
      if (event.key === "ArrowLeft") previous();
      if (event.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return {
    next,
    previous,
    go,
    hasFailed: (id: string) => failed.has(id),
    markFailed: (id: string) => setFailed((prev) => new Set(prev).add(id)),
    retry: (id: string) =>
      setFailed((prev) => {
        const without = new Set(prev);
        without.delete(id);
        return without;
      }),
  };
}
