"use client";

import { useCallback, useRef, useState } from "react";
import { batchApiClient } from "./batchApiClient";

/**
 * "Try again" on a row whose suggestion failed (B4 Retryable error): the form's ask on that product. The ask id stays the same
 * until an answer comes back, so a tap whose reply was lost replays the ask and never pays twice (ai-listing-assist D12).
 */
export function useRetrySuggestion(orgId: string, batchId: string, refresh: () => Promise<unknown>) {
  const ids = useRef(new Map<string, string>());
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const retry = useCallback(async (groupId: string) => {
    setBusy(groupId);
    setFailed(null);
    const askId = ids.current.get(groupId) ?? crypto.randomUUID();
    ids.current.set(groupId, askId);
    try {
      await batchApiClient.retrySuggestion(orgId, batchId, groupId, askId);
      ids.current.delete(groupId);
      await refresh();
    } catch {
      setFailed(groupId);
    } finally {
      setBusy(null);
    }
  }, [batchId, orgId, refresh]);

  return { busy, failed, retry };
}
