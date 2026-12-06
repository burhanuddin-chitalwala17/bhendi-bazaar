"use client";

import { useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ROUTES } from "@server/shared/routes";
import { INBOX_FILTER, type InboxPlatform } from "@server/inbox/inbox-view.types";
import { ALL_FILTER, pickFilter } from "./inbox-view";

export interface InboxViewKey {
  platform: InboxPlatform;
  /** `all` or a filter: what the address says. */
  filterKey: string;
}

export const viewKey = (view: InboxViewKey) => `${view.platform}:${view.filterKey}`;
const FILTER_KEYS: readonly string[] = [ALL_FILTER, ...Object.values(INBOX_FILTER)];

function viewIn(search: URLSearchParams | string, platforms: readonly InboxPlatform[]): InboxViewKey | null {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const platform = params.get("tab") as InboxPlatform | null;
  const filterKey = params.get("filter");
  return platform && platforms.includes(platform) && filterKey && FILTER_KEYS.includes(filterKey) ? { platform, filterKey } : null;
}

/**
 * Which tab and filter the inbox shows, as its address says (inbox-core Q32). A switch pushes the address, which
 * Next carries into `useSearchParams` a transition later; meanwhile the choice shows at once. Back moves the
 * address again and the view follows it.
 */
export function useInboxAddress(orgId: string, platforms: readonly InboxPlatform[], initial: InboxViewKey) {
  const fromAddress = viewIn(useSearchParams(), platforms) ?? initial;
  const [chosen, setChosen] = useState<{ view: InboxViewKey; from: string } | null>(null);
  // Still on the way: the hook has not caught up with the address this switch just pushed.
  const arriving =
    chosen !== null && viewKey(fromAddress) === chosen.from && viewKey(viewIn(window.location.search, platforms) ?? initial) === viewKey(chosen.view);
  const view = arriving ? chosen.view : fromAddress;
  const from = viewKey(fromAddress);

  const show = useCallback(
    (next: InboxViewKey) => {
      setChosen({ view: next, from });
      window.history.pushState(null, "", ROUTES.org.inbox(orgId, next.platform, next.filterKey));
    },
    [orgId, from],
  );

  return { view, key: viewKey(view), filter: pickFilter(view.filterKey, 0), untouched: chosen === null, show };
}

/** The filter a platform opens on: Needs you when anything there needs the shop (ux journey 1). */
export const openingFilter = (needsYou: number): string => pickFilter(undefined, needsYou) ?? ALL_FILTER;
