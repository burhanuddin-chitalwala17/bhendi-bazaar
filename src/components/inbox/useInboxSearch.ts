"use client";

import { useDebouncedSearch } from "@/hooks/core/useDebouncedSearch";
import { useDelayedFlag } from "@/hooks/core/useDelayedFlag";
import type { InboxPlatform } from "@server/inbox/inbox-view.types";
import { inboxApiClient } from "./inboxApiClient";

/** Past this, the box says it is still searching (ux "Slow"). */
export const SLOW_SEARCH_MS = 3_000;

/** A person by name or handle in the current tab (R11, D8); an empty box searches nothing. */
export function useInboxSearch(orgId: string, platform: InboxPlatform, term: string) {
  const { query, data, isSearching, error } = useDebouncedSearch(
    term.trim(),
    (q) => inboxApiClient.list(orgId, { platform, q }),
    { skipEmpty: true, dependencies: [orgId, platform] },
  );
  const slow = useDelayedFlag(isSearching, SLOW_SEARCH_MS);
  return { active: query !== "", rows: data?.rows ?? null, isSearching, slow, error };
}
