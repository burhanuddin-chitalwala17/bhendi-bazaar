"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * "Discard your voice note?" for leaving the page while recording (voice-input Q10): closing the tab, and a link to another page of
 * ours. The page's own "Leave without saving?" guard is separate; this one only asks while a recording is live.
 */
export function useRecordingLeaveGuard(active: boolean, onDiscard: () => void) {
  const router = useRouter();
  const [href, setHref] = useState<string | null>(null);
  const leaving = useRef(false);

  useEffect(() => {
    if (!active) return;
    const onUnload = (event: BeforeUnloadEvent) => {
      if (leaving.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event: MouseEvent) => {
      if (leaving.current || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || (anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      event.preventDefault();
      event.stopPropagation();
      setHref(`${url.pathname}${url.search}${url.hash}`);
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [active]);

  const keep = useCallback(() => setHref(null), []);
  const discard = useCallback(() => {
    const target = href;
    leaving.current = true;
    setHref(null);
    onDiscard();
    if (target) router.push(target);
  }, [href, onDiscard, router]);

  return { asking: href !== null, keep, discard };
}
