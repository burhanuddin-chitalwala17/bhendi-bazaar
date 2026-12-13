"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CATALOGUE_SYNC_RESULT, type WhatsAppCatalogueDTO } from "@server/channels/whatsapp-catalogue/catalogue-view.types";
import { channelsApiClient } from "./channelsApiClient";

export const SYNC_STATUS = { IDLE: "idle", SYNCING: "syncing", SLOW: "slow", DONE: "done", FAILED: "failed" } as const;
export type SyncStatus = (typeof SYNC_STATUS)[keyof typeof SYNC_STATUS];

/** ux.md "Slow": past this, "Still syncing…". */
export const SYNC_SLOW_MS = 3_000;
const SYNC_POLL_MS = 3_000;
const SYNC_WAIT_MS = 2 * 60_000;

/**
 * Sync now (D7): queues a sync, then asks after the line until an update finishes after the server queued it, handing
 * each line read to `onLine`. Pending → slow → done; a refused queue is failed.
 */
export function useCatalogueSyncNow(orgId: string, onLine: (line: WhatsAppCatalogueDTO) => void) {
  const [status, setStatus] = useState<SyncStatus>(SYNC_STATUS.IDLE);
  const onLineRef = useRef(onLine);
  onLineRef.current = onLine;
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => clear, []);

  const sync = useCallback(async () => {
    clear();
    const tappedAt = Date.now();
    let queuedAt = 0;
    setStatus(SYNC_STATUS.SYNCING);
    timers.current.push(setTimeout(() => setStatus((s) => (s === SYNC_STATUS.SYNCING ? SYNC_STATUS.SLOW : s)), SYNC_SLOW_MS));
    try {
      const answer = await channelsApiClient.whatsappCatalogueSync(orgId);
      if (answer.result !== CATALOGUE_SYNC_RESULT.QUEUED || !answer.queuedAt) return (clear(), setStatus(SYNC_STATUS.FAILED));
      queuedAt = Date.parse(answer.queuedAt);
    } catch {
      return (clear(), setStatus(SYNC_STATUS.FAILED));
    }
    const ask = async () => {
      if (Date.now() - tappedAt >= SYNC_WAIT_MS) return (clear(), setStatus(SYNC_STATUS.IDLE));
      try {
        const { line } = await channelsApiClient.whatsappCatalogueLine(orgId);
        if (line) onLineRef.current(line);
        if (line?.updatedAt && Date.parse(line.updatedAt) >= queuedAt) return (clear(), setStatus(SYNC_STATUS.DONE));
      } catch {
        // Asked again on the next tick.
      }
      timers.current.push(setTimeout(ask, SYNC_POLL_MS));
    };
    timers.current.push(setTimeout(ask, SYNC_POLL_MS));
  }, [orgId]);

  return { status, sync };
}
