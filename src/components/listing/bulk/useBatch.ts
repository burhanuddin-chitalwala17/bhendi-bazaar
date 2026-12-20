"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BATCH_STATE, ROW_STATE, type ListingBatchDTO } from "@server/listing/bulk/batch.types";
import { batchApiClient } from "./batchApiClient";

/** The device asks whether anything changed this often while the tab is in view (bulk-photo-drop D6). */
export const BATCH_CHECK_MS = 5_000;
/** ...and this often when nothing is being sorted, made or written (D6). */
export const BATCH_IDLE_MS = 30_000;

/** Something is moving on the server: sorting, making, uploading, or a draft still being written. */
const isMoving = (batch: ListingBatchDTO | null): boolean =>
  batch !== null &&
  (batch.state === BATCH_STATE.UPLOADING || batch.state === BATCH_STATE.SORTING || batch.state === BATCH_STATE.MAKING ||
    batch.rows.some((row) => row.state === ROW_STATE.WAITING || row.state === ROW_STATE.WRITING));

/**
 * The open batch as the server last said it: one cheap check at an interval, the whole batch only when its version moved.
 * A failed read keeps what is on screen and says so; the next tick tries again.
 */
export function useBatch(orgId: string, initial: ListingBatchDTO | null) {
  const [batch, setBatch] = useState<ListingBatchDTO | null>(initial);
  const [failed, setFailed] = useState(false);
  /** The state the batch was in when the server stopped reporting one: finished or closed while we looked (B4 Empty). */
  const [gone, setGone] = useState<{ finished: boolean } | null>(null);
  const version = useRef(initial?.version);
  const latest = useRef<ListingBatchDTO | null>(initial);
  /** This device closed the batch: a missing batch afterwards is a close, not a finish. */
  const closedHere = useRef(false);
  const inflight = useRef<Promise<void> | null>(null);

  /** `full` reads the whole batch whatever the version says: a draft edited in its form does not bump the batch (D6). */
  const refresh = useCallback(async (full = false): Promise<ListingBatchDTO | null> => {
    if (inflight.current) {
      await inflight.current;
      if (!full) return latest.current;
    }
    let release: () => void = () => undefined;
    inflight.current = new Promise<void>((resolve) => void (release = resolve));
    try {
      const reply = await batchApiClient.current(orgId, full ? undefined : version.current);
      setFailed(false);
      if ("unchanged" in reply) return latest.current;
      const before = latest.current;
      if (reply.batch !== null) setGone(null);
      else if (before && (before.state === BATCH_STATE.QUEUE || before.state === BATCH_STATE.MAKING)) setGone({ finished: !closedHere.current });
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
  const moving = isMoving(batch);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, moving ? BATCH_CHECK_MS : BATCH_IDLE_MS);
    // Coming back to the tab reads in full: the shop may have edited a draft meanwhile.
    const back = () => {
      if (document.visibilityState === "visible") void refresh(true);
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [active, moving, refresh]);

  return { batch, failed, gone, refresh, markClosed: () => void (closedHere.current = true) };
}
