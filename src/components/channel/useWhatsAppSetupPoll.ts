"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { channelsApiClient } from "./channelsApiClient";

const POLL_MS = 3_000;
const LONG_MS = 3_000;
const SLOW_MS = 60_000;

/**
 * While WhatsApp setup runs (connect-whatsapp ux.md "Setting up", "Slow"): asks every few seconds,
 * and redraws the page once it has ended. Reports how long it has been waiting, for the card's line.
 */
export function useWhatsAppSetupPoll(orgId: string, since: string | null): "short" | "long" | "slow" {
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  });
  const [elapsed, setElapsed] = useState(() => (since ? Math.max(0, Date.now() - Date.parse(since)) : 0));

  useEffect(() => {
    // From the sign-up, not the mount: a reload mid-setup still reaches the Slow line on time.
    const started = since ? Math.min(Date.parse(since), Date.now()) : Date.now();
    let stopped = false;
    const timer = setInterval(() => {
      setElapsed(Date.now() - started);
    }, 1_000);
    const poll = setInterval(() => {
      channelsApiClient
        .whatsappSettingUp(orgId)
        .then(({ settingUp }) => {
          if (!settingUp && !stopped) {
            stopped = true;
            routerRef.current.refresh();
          }
        })
        // A missed answer is asked again on the next tick.
        .catch(() => undefined);
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
      clearInterval(poll);
    };
  }, [orgId, since]);

  return elapsed >= SLOW_MS ? "slow" : elapsed >= LONG_MS ? "long" : "short";
}
