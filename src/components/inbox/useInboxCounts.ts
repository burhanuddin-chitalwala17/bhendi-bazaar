"use client";

import { create } from "zustand";
import type { InboxCountsDTO } from "@server/inbox/inbox-view.types";
import { inboxApiClient } from "./inboxApiClient";

/**
 * The inbox's counts as the feed last read them (inbox-core R4, Q24, Q32): the menu's badge and the tabs read them
 * here, so no page is re-rendered to move a number. Kept per shop and timed, so a count shows only for its own shop
 * and only over a server read older than it.
 */
interface ReadCounts {
  orgId: string;
  counts: InboxCountsDTO;
  /** When the read was asked for, ms. */
  at: number;
}
const useCountsStore = create<{ read: ReadCounts | null }>(() => ({ read: null }));

/** This shop's counts if the feed read them after `renderedAt` (the server's read, ms); else null: keep the server's. */
export function useInboxCounts(orgId: string, renderedAt: number): InboxCountsDTO | null {
  return useCountsStore((state) => (state.read && state.read.orgId === orgId && state.read.at > renderedAt ? state.read.counts : null));
}

const inFlight = new Map<string, Promise<void>>();

/** Read this shop's counts again; a read already going for it answers for this one, and a failed read keeps the last. */
export function refreshInboxCounts(orgId: string): Promise<void> {
  const going = inFlight.get(orgId);
  if (going) return going;
  const at = Date.now();
  const read = inboxApiClient
    .counts(orgId)
    .then((counts) => {
      const shown = useCountsStore.getState().read;
      if (!shown || shown.orgId !== orgId || shown.at < at) useCountsStore.setState({ read: { orgId, counts, at } });
    })
    .catch(() => undefined)
    .finally(() => inFlight.delete(orgId));
  inFlight.set(orgId, read);
  return read;
}

/** Test seam: the store is module-wide. */
export function resetInboxCounts(): void {
  useCountsStore.setState({ read: null });
  inFlight.clear();
}
