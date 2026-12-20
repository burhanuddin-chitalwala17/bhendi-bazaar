"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ListingBatchDTO } from "@server/listing/bulk/batch.types";
import { batchApiClient } from "./batchApiClient";

/** The device asks whether anything changed this often while the tab is in view (bulk-photo-drop D6). */
export const BATCH_CHECK_MS = 5_000;

/**
 * The open batch as the server last said it: one cheap check at an interval, the whole batch only when its version moved.
 * A failed read keeps what is on screen and says so; the next tick tries again.
 */
export function useBatch(orgId: string, initial: ListingBatchDTO | null) {
  const [batch, setBatch] = useState<ListingBatchDTO | null>(initial);
  const [failed, setFailed] = useState(false);
  const version = useRef(initial?.version);
  const latest = useRef<ListingBatchDTO | null>(initial);
  const inflight = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async (): Promise<ListingBatchDTO | null> => {
    if (inflight.current) {
      await inflight.current;
      return latest.current;
    }
    let release: () => void = () => undefined;
    inflight.current = new Promise<void>((resolve) => void (release = resolve));
    try {
      const reply = await batchApiClient.current(orgId, version.current);
      setFailed(false);
      if ("unchanged" in reply) return latest.current;
      version.current = reply.batch?.version;
      latest.current = reply.batch;
      setBatch(reply.batch);
      return reply.batch;
    } catch {
      setFailed(true);
    } finally {
      inflight.current = null;
      release();
    }
    return latest.current;
  }, [orgId]);

  const active = batch !== null;
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, BATCH_CHECK_MS);
    return () => clearInterval(timer);
  }, [active, refresh]);

  return { batch, failed, refresh };
}
