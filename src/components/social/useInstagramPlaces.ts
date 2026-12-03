"use client";

import { useCallback } from "react";

import { useDebouncedSearch } from "@/hooks/core/useDebouncedSearch";
import { postsApiClient } from "./postsApiClient";

/** The Location search as the shop types (instagram-publishing D5): debounced, and nothing asked for an empty box. */
export function useInstagramPlaces(orgId: string, term: string) {
  const search = useCallback(async (q: string, signal: AbortSignal) => (await postsApiClient.searchPlaces(orgId, q, signal)).places, [orgId]);
  return useDebouncedSearch(term.trim(), search, { delay: 300, skipEmpty: true, dependencies: [orgId] });
}
