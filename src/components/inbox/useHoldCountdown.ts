"use client";

import { useEffect, useState } from "react";

const secondsLeft = (until: string | null) => (until ? Math.max(0, Math.ceil((Date.parse(until) - Date.now()) / 1000)) : 0);

/** Whole seconds until a held reply goes (Q16). Display only: the row's state says whether it went. */
export function useHoldCountdown(sendAfter: string | null): number {
  const [left, setLeft] = useState(() => secondsLeft(sendAfter));
  useEffect(() => {
    setLeft(secondsLeft(sendAfter));
    if (!sendAfter) return;
    const timer = setInterval(() => {
      const next = secondsLeft(sendAfter);
      setLeft(next);
      if (next === 0) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [sendAfter]);
  return left;
}
