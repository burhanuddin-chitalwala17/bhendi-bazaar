"use client";

import { useEffect, useState } from "react";

/**
 * The time as a Date, read after mount and again every `everyMs`. It is null on the server and on the first client
 * render, so a line that counts an age cannot disagree with the HTML it hydrates (a minute boundary in between).
 */
export function useClock(everyMs = 60_000): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}
