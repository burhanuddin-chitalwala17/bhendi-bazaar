"use client";

import { useAsyncData } from "@/hooks/core/useAsyncData";
import { assistApiClient } from "@/components/listing/assistApiClient";
import { pauseReasonWords } from "./bulk-words";

/**
 * The shop's real reason for a pause, read before the first tap (bulk-photo-drop B1 Refused): a spend limit is named here,
 * not only after a sort. Null when nothing is paused, when AI listing is switched off (never read; the screen says so itself), or when
 * the read fails: the server decides at the tap.
 */
export function usePausedReason(orgId: string, canSort: boolean): string | null {
  const { data } = useAsyncData((signal) => assistApiClient.usage(orgId, false, signal), { enabled: canSort, refetchDependencies: [orgId, canSort] });
  return data?.standing ? pauseReasonWords(data.standing.reason) : null;
}
