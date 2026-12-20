"use client";

import { useEffect, useState } from "react";

/** The time, again every `everyMs`: for a line that counts an age ("Waiting to start · 3 minutes"). */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}
