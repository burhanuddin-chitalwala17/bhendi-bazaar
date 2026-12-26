"use client";

import { useCallback, useState } from "react";
import { batchApiClient } from "./batchApiClient";
import { PHOTO_STATE, BATCH_STATE, type ListingBatchDTO } from "@server/listing/bulk/batch.types";
import type { BatchUploads } from "./useBatchUpload";
import type { usePickedPhotos } from "./usePickedPhotos";

export const FLOW = { IDLE: "idle", BUSY: "busy", PARTIAL: "partial", FAILED: "failed" } as const;
export type FlowPhase = (typeof FLOW)[keyof typeof FLOW];

interface Options {
  orgId: string;
  batch: ListingBatchDTO | null;
  picked: ReturnType<typeof usePickedPhotos>;
  uploads: BatchUploads;
  /** AI listing is held: the batch is sorted for the shop. Otherwise every photo goes into one group to sort by hand. */
  canSort: boolean;
  refresh: () => Promise<ListingBatchDTO | null>;
}

export interface Problem {
  /** "start": the batch or the photos did not register; "sort": the sort did not start; "code": the shop has no code to upload under. */
  at: "start" | "sort" | "code";
}

/**
 * B1's one primary (D2): start or find the batch, keep the picked photos on the device and register them, send them one by
 * one, then ask for the sort once they are up. Some that would not go up are asked about first (B1 Partial). Leaving the
 * screen does not stop the sending (the provider holds it); the sort is asked for from here, so it waits for the shop's next tap.
 */
export function useSortFlow({ orgId, batch, picked, uploads, canSort, refresh }: Options) {
  const [phase, setPhase] = useState<FlowPhase>(FLOW.IDLE);
  const [partial, setPartial] = useState<{ failed: number; ok: number } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [empty, setEmpty] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);

  const sortNow = useCallback(
    async (batchId: string) => {
      try {
        if (canSort) await batchApiClient.sort(orgId, batchId);
        else await batchApiClient.sortMyself(orgId, batchId);
        await uploads.settle(batchId);
        await refresh();
        setPhase(FLOW.IDLE);
      } catch {
        setProblem({ at: "sort" });
        setPhase(FLOW.FAILED);
      }
    },
    [canSort, orgId, refresh, uploads],
  );

  const check = useCallback(
    async (batchId: string) => {
      const fresh = await refresh();
      const photos = fresh?.photos ?? [];
      const failed = photos.filter((photo) => photo.state === PHOTO_STATE.FAILED).length;
      const ok = photos.filter((photo) => photo.state === PHOTO_STATE.UPLOADED).length;
      if (failed > 0) {
        setPartial({ failed, ok });
        setPhase(FLOW.PARTIAL);
        return;
      }
      setPartial(null);
      await sortNow(batchId);
    },
    [refresh, sortNow],
  );

  const start = useCallback(async () => {
    const held = (batch?.photos.length ?? 0) + picked.photos.length;
    if (held === 0) {
      setEmpty(true);
      return;
    }
    setEmpty(false);
    setProblem(null);
    if (uploads.canUpload === false) {
      setProblem({ at: "code" });
      setPhase(FLOW.FAILED);
      return;
    }
    setPhase(FLOW.BUSY);
    try {
      let batchId = batch?.id;
      if (!batchId) {
        const started = await batchApiClient.start(orgId);
        batchId = started.id;
        if (!started.created && started.state !== BATCH_STATE.UPLOADING) {
          setBatchOpen(true);
          await refresh();
          setPhase(FLOW.IDLE);
          return;
        }
      }
      if (picked.photos.length > 0) {
        const { done } = await uploads.begin(batchId, picked.photos);
        picked.clear();
        await done;
      } else {
        await uploads.whenIdle();
      }
      await check(batchId);
    } catch {
      setProblem({ at: "start" });
      setPhase(FLOW.FAILED);
    }
  }, [batch, check, orgId, picked, refresh, uploads]);

  /** "Try again" on failed photos: they go up once more, then the same check. */
  const retry = useCallback(async () => {
    if (!batch) return;
    setPhase(FLOW.BUSY);
    try {
      await uploads.retry();
      await uploads.whenIdle();
      await check(batch.id);
    } catch {
      setProblem({ at: "start" });
      setPhase(FLOW.FAILED);
    }
  }, [batch, check, uploads]);

  /** "Sort the {k}": the ones that went up are sorted and the rest left out. */
  const sortThose = useCallback(async () => {
    if (!batch) return;
    setPhase(FLOW.BUSY);
    await sortNow(batch.id);
  }, [batch, sortNow]);

  /** "Carry on" with photos this phone no longer holds: they are marked failed, and the rest is sorted. */
  const carryOn = useCallback(
    async (clientKeys: string[]) => {
      if (!batch) return;
      setPhase(FLOW.BUSY);
      try {
        for (const key of clientKeys) await batchApiClient.reportPhoto(orgId, batch.id, key, { state: PHOTO_STATE.FAILED });
        await sortNow(batch.id);
      } catch {
        setProblem({ at: "start" });
        setPhase(FLOW.FAILED);
      }
    },
    [batch, orgId, sortNow],
  );

  return { phase, partial, problem, empty, batchOpen, start, retry, sortThose, carryOn };
}
