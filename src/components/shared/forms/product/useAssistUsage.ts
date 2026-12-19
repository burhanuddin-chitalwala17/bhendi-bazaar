"use client";

import { useEffect, useState } from "react";
import { useAsyncData } from "@/hooks/core/useAsyncData";
import { assistApiClient } from "@/components/listing/assistApiClient";
import type { AssistUsageDTO } from "@server/listing/assist.types";

/**
 * What is left of the shop's limits, for the count line (ux.md W1): read when the step opens and again on a tap, and
 * the answer to an ask carries a fresher one. A failed read is no line at all: the server decides at the tap.
 */
export function useAssistUsage(orgId: string, team: boolean, active: boolean) {
  const { data, refetch } = useAsyncData((signal) => assistApiClient.usage(orgId, team, signal), {
    enabled: !!orgId && active,
    refetchDependencies: [orgId, team, active],
  });
  const [adopted, setAdopted] = useState<AssistUsageDTO | null>(null);
  // A read that lands after an ask's own answer is the newer.
  useEffect(() => setAdopted(null), [data]);
  return { usage: adopted ?? data, refresh: () => void refetch(), adopt: setAdopted };
}
