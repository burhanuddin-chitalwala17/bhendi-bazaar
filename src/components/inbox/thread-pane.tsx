"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { InboxPlatform } from "@server/inbox/inbox-view.types";

/**
 * Which tab the list beside a thread shows (Q28). The list lives in the threads' layout, so switching chats
 * re-renders only the thread; the open thread says its platform here, and the list re-reads only when it changes.
 */
const PaneContext = createContext<{ platform: InboxPlatform | null; setPlatform: (platform: InboxPlatform) => void } | null>(null);

export function ThreadPaneProvider({ children }: { children: ReactNode }) {
  const [platform, setPlatform] = useState<InboxPlatform | null>(null);
  return <PaneContext.Provider value={{ platform, setPlatform }}>{children}</PaneContext.Provider>;
}

export function useThreadPanePlatform(): InboxPlatform | null {
  return useContext(PaneContext)?.platform ?? null;
}

/** Rendered by a thread's page: tells the list beside it which tab to show. Renders nothing. */
export function ThreadPaneMark({ platform }: { platform: InboxPlatform }) {
  const setPlatform = useContext(PaneContext)?.setPlatform;
  useEffect(() => setPlatform?.(platform), [platform, setPlatform]);
  return null;
}
