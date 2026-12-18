"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { uploadBatch } from "@/lib/image/upload-batch";
import type { UploadEndpoints } from "@/lib/image/upload-endpoints";
import type { DraftStore } from "@/lib/offline/draft-store";
import { imageFileProblem } from "@server/catalog/image-paths";

export const TILE_STATUS = { WAITING: "waiting", UPLOADING: "uploading", FAILED: "failed", REFUSED: "refused" } as const;
export type TileStatus = (typeof TILE_STATUS)[keyof typeof TILE_STATUS];

export interface PhotoTile {
  id: string;
  name: string;
  status: TileStatus;
  /** An object URL of the picked file, so the tile shows the picture while it waits. */
  preview: string;
  /** Why a refused file cannot be used. */
  reason?: string;
}

interface Options {
  store: DraftStore;
  /** Where the queue is kept: the draft's id, or `new:<orgId>` until one exists. */
  queueKey: string;
  online: boolean;
  endpoints: UploadEndpoints;
  pathFor: (file: File) => string;
  /** The stored URLs of photos that went up, in the order they were added. */
  onUploaded: (urls: string[]) => void;
}

let counter = 0;
const nextId = () => `wait-${Date.now().toString(36)}-${(counter += 1)}`;

/**
 * Photographs picked with no connection (listing-drafts D17, R14). Each is kept as bytes in the device's queue and
 * shown as a tile; with a connection they go up the way every gallery upload does and join the gallery. Never in the
 * media manager's own state, which is for what has already landed.
 */
export function useWaitingPhotos({ store, queueKey, online, endpoints, pathFor, onUploaded }: Options) {
  const [tiles, setTiles] = useState<PhotoTile[]>([]);
  const files = useRef(new Map<string, File>());
  const busy = useRef(false);
  const latest = useRef({ endpoints, pathFor, onUploaded, queueKey });
  latest.current = { endpoints, pathFor, onUploaded, queueKey };

  const patch = useCallback((id: string, change: Partial<PhotoTile>) => setTiles((current) => current.map((tile) => (tile.id === id ? { ...tile, ...change } : tile))), []);

  // What a closed tab left behind.
  useEffect(() => {
    let live = true;
    void store.load(queueKey).then((queued) => {
      if (!live) return;
      setTiles((current) => {
        const known = new Set(current.map((tile) => tile.id));
        const fresh = queued.photos.filter((photo) => !known.has(photo.id));
        for (const photo of fresh) files.current.set(photo.id, new File([photo.file], photo.name, { type: photo.type }));
        return [...current, ...fresh.map((photo) => ({ id: photo.id, name: photo.name, status: TILE_STATUS.WAITING, preview: URL.createObjectURL(photo.file) }))];
      });
    });
    return () => void (live = false);
  }, [store, queueKey]);

  const drop = useCallback(
    async (ids: string[]) => {
      for (const id of ids) {
        files.current.delete(id);
        await store.removePhoto(latest.current.queueKey, id);
      }
      setTiles((current) => {
        current.filter((tile) => ids.includes(tile.id)).forEach((tile) => URL.revokeObjectURL(tile.preview));
        return current.filter((tile) => !ids.includes(tile.id));
      });
    },
    [store],
  );

  /** Everything waiting goes up in one batch; the ones that land join the gallery, the rest are marked failed. */
  const upload = useCallback(
    async (only?: string[]) => {
      if (busy.current) return;
      const queue = [...files.current.entries()].filter(([id]) => (only ? only.includes(id) : true));
      if (queue.length === 0) return;
      busy.current = true;
      const ids = queue.map(([id]) => id);
      ids.forEach((id) => patch(id, { status: TILE_STATUS.UPLOADING }));
      try {
        const { endpoints: target, pathFor: path } = latest.current;
        const result = await uploadBatch(queue.map(([, file]) => file), { endpoints: target, pathFor: path });
        const landed: string[] = [];
        const landedIds: string[] = [];
        result.urls.forEach((url, index) => {
          if (url) {
            landed.push(url);
            landedIds.push(ids[index]);
          } else patch(ids[index], { status: TILE_STATUS.FAILED });
        });
        if (landed.length > 0) {
          latest.current.onUploaded(landed);
          await drop(landedIds);
        }
      } catch {
        ids.forEach((id) => patch(id, { status: TILE_STATUS.FAILED }));
      } finally {
        busy.current = false;
      }
    },
    [drop, patch],
  );

  const add = useCallback(
    async (picked: File[]) => {
      const accepted: File[] = [];
      const refused: PhotoTile[] = [];
      for (const file of picked) {
        const problem = imageFileProblem(file);
        if (problem) refused.push({ id: nextId(), name: file.name, status: TILE_STATUS.REFUSED, preview: "", reason: problem });
        else accepted.push(file);
      }
      const made = accepted.map((file) => ({ id: nextId(), file }));
      made.forEach(({ id, file }) => files.current.set(id, file));
      setTiles((current) => [
        ...current,
        ...refused,
        ...made.map(({ id, file }) => ({ id, name: file.name, status: TILE_STATUS.WAITING, preview: URL.createObjectURL(file) })),
      ]);
      await store.addPhotos(latest.current.queueKey, made.map(({ id, file }) => ({ id, file, name: file.name, type: file.type, slot: null })));
    },
    [store],
  );

  // The connection is back, or a photo was added with one: what waits goes up.
  const waiting = tiles.some((tile) => tile.status === TILE_STATUS.WAITING);
  useEffect(() => {
    if (online && waiting) void upload();
  }, [online, waiting, upload]);

  const remove = useCallback((id: string) => drop([id]), [drop]);
  const retry = useCallback((id: string) => upload([id]), [upload]);
  const dismiss = useCallback((id: string) => setTiles((current) => current.filter((tile) => tile.id !== id)), []);

  return { tiles, add, remove, retry, dismiss, waitingCount: tiles.filter((tile) => tile.status !== TILE_STATUS.REFUSED).length };
}
