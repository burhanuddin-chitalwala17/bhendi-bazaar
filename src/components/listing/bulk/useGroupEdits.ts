"use client";

import { useCallback, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { BATCH_GROUP_MAX, BATCH_MESSAGE, type ListingBatchDTO } from "@server/listing/bulk/batch.types";
import { batchApiClient } from "./batchApiClient";
import {
  fromBatch, joinGroups, movePhotos, notSameDesign, photoCount, productsOf, removeGroup, removePhotos, splitGroup, toWrite,
  type EditGroup, type MoveTarget,
} from "./group-edits";

export const SAVE = { SAVED: "saved", FAILED: "failed", CHANGED: "changed" } as const;
export type SaveState = (typeof SAVE)[keyof typeof SAVE];

/**
 * B3's groups while the shop checks them (D4): every edit shows at once and is sent to the batch, one request at a time, against
 * the version last read. A save that fails keeps the edit and is tried again with the next one and with Make drafts; a batch
 * changed on another device says so and waits for a reload.
 */
export function useGroupEdits(orgId: string, batch: ListingBatchDTO) {
  const [groups, setGroups] = useState<EditGroup[]>(() => fromBatch(batch.rows.map((row) => row.group)));
  const [selected, setSelected] = useState<string[]>([]);
  const [save, setSave] = useState<SaveState>(SAVE.SAVED);
  const latest = useRef(groups);
  const version = useRef(batch.version);
  const dirty = useRef(false);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  const send = useCallback(async (): Promise<SaveState> => {
    if (!dirty.current) return SAVE.SAVED;
    // An empty list is sent too: every photo removed is a state the shop may leave and come back to (B3 Empty).
    const snapshot = toWrite(latest.current);
    dirty.current = false;
    try {
      const reply = await batchApiClient.saveGroups(orgId, batch.id, version.current, snapshot);
      version.current = reply.version;
      setSave(SAVE.SAVED);
      return SAVE.SAVED;
    } catch (error) {
      dirty.current = true;
      const changed = error instanceof ApiError && error.message === BATCH_MESSAGE.GROUPS_CHANGED;
      setSave(changed ? SAVE.CHANGED : SAVE.FAILED);
      return changed ? SAVE.CHANGED : SAVE.FAILED;
    }
  }, [orgId, batch.id]);

  /** Sends what is not yet sent; resolves with how it ended. */
  const flush = useCallback((): Promise<SaveState> => {
    const next = chain.current.then(send, send);
    chain.current = next.catch(() => undefined);
    return next;
  }, [send]);

  const edit = useCallback(
    (change: (groups: EditGroup[]) => EditGroup[]) => {
      const next = change(latest.current);
      latest.current = next;
      dirty.current = true;
      setGroups(next);
      setSelected((current) => current.filter((id) => next.some((g) => g.photoAssetIds.includes(id))));
      void flush();
    },
    [flush],
  );

  const toggle = useCallback((assetId: string) => setSelected((current) => (current.includes(assetId) ? current.filter((id) => id !== assetId) : [...current, assetId])), []);
  const clear = useCallback(() => setSelected([]), []);

  return {
    groups,
    selected,
    save,
    flush,
    toggle,
    clear,
    products: productsOf(groups),
    photos: photoCount(groups),
    overLimit: productsOf(groups) > BATCH_GROUP_MAX,
    move: (assetIds: string[], target: MoveTarget) => edit((g) => movePhotos(g, assetIds, target)),
    join: (intoKey: string, fromKey: string) => edit((g) => joinGroups(g, intoKey, fromKey)),
    split: (key: string) => edit((g) => splitGroup(g, key)),
    separate: (key: string) => edit((g) => notSameDesign(g, key)),
    removePhoto: (assetIds: string[]) => edit((g) => removePhotos(g, assetIds)),
    removeWhole: (key: string) => edit((g) => removeGroup(g, key)),
  };
}

export type GroupEdits = ReturnType<typeof useGroupEdits>;
