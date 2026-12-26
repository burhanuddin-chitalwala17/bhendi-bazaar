"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Back on the tab within this, the page is not read again. */
export const REFRESH_ON_FOCUS_MIN_GAP_MS = 30_000;

/**
 * Re-reads the server-rendered page when the tab or window comes back into view, at most once per `minGapMs`, so a
 * list changed on another device shows its newer state (listing-drafts ux.md S1 Stale).
 */
export function useRefreshOnFocus(minGapMs: number = REFRESH_ON_FOCUS_MIN_GAP_MS) {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const back = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - last < minGapMs) return;
      last = now;
      router.refresh();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [minGapMs, router]);
}
