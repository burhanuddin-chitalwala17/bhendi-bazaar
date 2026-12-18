"use client";

import { useCallback, useEffect, useRef } from "react";

/** A second counts while an input was made in the last this many seconds (hld.md D14). */
export const ACTIVE_WINDOW_SECONDS = 30;

/**
 * Seconds spent on a draft by the 30-second rule (listing-drafts D17): one for each second the page is visible
 * with an input event in the last 30. `take` hands the count to the next autosave and resets it; `give` returns it
 * when that save did not land, so a refused save does not erase the time.
 */
export function useActiveSeconds() {
  const lastInput = useRef<number | null>(null);
  const seconds = useRef(0);

  useEffect(() => {
    const noteInput = () => void (lastInput.current = Date.now());
    const events = ["input", "keydown", "pointerdown", "change"] as const;
    for (const name of events) document.addEventListener(name, noteInput, true);
    const tick = setInterval(() => {
      if (document.visibilityState === "hidden" || lastInput.current === null) return;
      if (Date.now() - lastInput.current <= ACTIVE_WINDOW_SECONDS * 1000) seconds.current += 1;
    }, 1000);
    return () => {
      for (const name of events) document.removeEventListener(name, noteInput, true);
      clearInterval(tick);
    };
  }, []);

  const take = useCallback((cap = Number.POSITIVE_INFINITY) => {
    const taken = Math.min(seconds.current, cap);
    seconds.current -= taken;
    return taken;
  }, []);
  const give = useCallback((count: number) => void (seconds.current += count), []);
  return { take, give };
}
