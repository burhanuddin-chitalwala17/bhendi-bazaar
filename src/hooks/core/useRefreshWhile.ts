"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export const REFRESH_WHILE_INTERVAL_MS = 10_000;
/** Ten minutes of asking; past that the wait is not the page's to solve. */
export const REFRESH_WHILE_MAX_TICKS = 60;

/**
 * Re-reads the server-rendered page every few seconds while `active` holds, and only while the
 * tab is in view, so a state the server is moving on its own (a video processing) shows without
 * a reload.
 */
export function useRefreshWhile(active: boolean, intervalMs: number = REFRESH_WHILE_INTERVAL_MS) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    let ticks = 0;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      ticks += 1;
      router.refresh();
      if (ticks >= REFRESH_WHILE_MAX_TICKS) clearInterval(timer);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [active, intervalMs, router]);
}
