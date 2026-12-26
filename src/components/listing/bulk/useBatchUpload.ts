"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { orgUploadEndpoints } from "@/lib/image/upload-endpoints";
import { uploadDirect } from "@/lib/image/upload-direct";
import { sha256HexOf } from "@/lib/image/hash";
import { downscaleImage } from "@/lib/image/downscale";
import type { BatchStore, StoredBatchPhoto } from "@/lib/offline/batch-store";
import { buildImagePath } from "@server/catalog/image-paths";
import { BATCH_STATE, PHOTO_STATE } from "@server/listing/bulk/batch.types";
import { batchApiClient } from "./batchApiClient";
import { TILE, type LocalPhoto } from "./batch-tiles";
import { minutesLeft } from "./bulk-words";
import { SEND, uploadAll, type SendJob, type UploadOutcome } from "./batch-uploader";
import type { PickedPhoto } from "./usePickedPhotos";

interface Options {
  orgId: string;
  /** The shop's code, which an upload's path must start with. */
  orgCode: string;
  online: boolean;
  store: BatchStore;
}

const STATUS_TILE = { [SEND.WAITING]: TILE.WAITING, [SEND.UPLOADING]: TILE.UPLOADING, [SEND.UPLOADED]: TILE.UPLOADED, [SEND.FAILED]: TILE.FAILED } as const;

/**
 * The queue that sends a batch's photos (bulk-photo-drop D2): one at a time, in order, each kept on the device until the
 * server confirms it, so an app closed at photo 12 resumes at 13. It lives in `BatchUploadProvider`, in the org layout, so
 * leaving the batch screen does not stop it; closing the app does, and the next open resumes from the device's store.
 */
export function useBatchUpload({ orgId, orgCode, online, store }: Options) {
  const [local, setLocal] = useState<LocalPhoto[]>([]);
  const [here, setHere] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [tookMs, setTookMs] = useState<number[]>([]);
  const held = useRef(new Map<string, StoredBatchPhoto>());
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const waiters = useRef<Array<() => void>>([]);
  const onlineNow = useRef(online);
  const alive = useRef(true);
  const resumed = useRef(false);
  const urls = useRef<string[]>([]);
  onlineNow.current = online;

  useEffect(() => {
    alive.current = true;
    const made = urls.current;
    return () => {
      alive.current = false;
      made.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const upsert = useCallback((photo: LocalPhoto) => setLocal((current) => (current.some((p) => p.clientKey === photo.clientKey) ? current.map((p) => (p.clientKey === photo.clientKey ? { ...p, ...photo } : p)) : [...current, photo])), []);
  const setStatus = useCallback((clientKey: string, status: LocalPhoto["status"]) => setLocal((current) => current.map((p) => (p.clientKey === clientKey ? { ...p, status } : p))), []);

  const sendAll = useCallback(
    (batchId: string, keys: string[]): Promise<UploadOutcome> => {
      const jobs: SendJob[] = keys.flatMap((key) => {
        const photo = held.current.get(key);
        return photo ? [{ clientKey: key, file: new File([photo.file], photo.name, { type: photo.type }) }] : [];
      });
      const work = () =>
        uploadAll(jobs, {
          send: async ({ file: shrunk }) => {
            // The shared upload rule: it may re-encode a shrunk photo smaller still; the server dedupes on the bytes sent.
            const file = await downscaleImage(shrunk);
            const result = await uploadDirect(buildImagePath("org", file.name, "batch", orgCode), file, orgUploadEndpoints(orgId));
            if (!result.assetId) throw new Error("The upload was not registered.");
            return result.assetId;
          },
          report: async (clientKey, report) => void (await batchApiClient.reportPhoto(orgId, batchId, clientKey, report)),
          confirmed: async (clientKey) => {
            held.current.delete(clientKey);
            await store.remove(batchId, clientKey);
          },
          online: () => onlineNow.current,
          waitOnline: () => new Promise<void>((resolve) => void waiters.current.push(resolve)),
          sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
          onStatus: (clientKey, status, took) => {
            if (!alive.current) return;
            setStatus(clientKey, STATUS_TILE[status]);
            if (took !== undefined) setTookMs((current) => [...current, took]);
          },
          cancelled: () => !alive.current,
        });
      const next = chain.current.then(work, work);
      chain.current = next.catch(() => undefined);
      return next;
    },
    [orgId, orgCode, setStatus, store],
  );

  useEffect(() => {
    if (!online) return;
    const flush = waiters.current.splice(0);
    flush.forEach((resolve) => resolve());
  }, [online]);

  /** Opens what a closed app left: the open batch's unsent photos, registered again (a known key is kept) and sent on. */
  const resume = useCallback(async () => {
    const ids = await store.batchIds(orgId);
    if (ids.length === 0) {
      resumed.current = true;
      setReady(true);
      return;
    }
    try {
      const reply = await batchApiClient.current(orgId);
      resumed.current = true;
      const batch = "batch" in reply ? reply.batch : null;
      for (const id of ids) if (id !== batch?.id || batch.state !== BATCH_STATE.UPLOADING) await store.clear(id);
      if (batch && batch.state === BATCH_STATE.UPLOADING && ids.includes(batch.id)) {
        const onServer = new Set(batch.photos.filter((photo) => photo.state === PHOTO_STATE.UPLOADED).map((photo) => photo.clientKey));
        const stored = await store.list(batch.id);
        for (const photo of stored.filter((p) => onServer.has(p.clientKey))) await store.remove(batch.id, photo.clientKey);
        const unsent = stored.filter((photo) => !onServer.has(photo.clientKey) && !held.current.has(photo.clientKey));
        for (const photo of unsent) {
          held.current.set(photo.clientKey, photo);
          const preview = URL.createObjectURL(photo.file);
          urls.current.push(preview);
          upsert({ clientKey: photo.clientKey, name: photo.name, bytes: photo.file.size, preview, status: TILE.WAITING });
        }
        if (unsent.length > 0) {
          await batchApiClient.registerPhotos(orgId, batch.id, unsent.map((p) => ({ clientKey: p.clientKey, ...(p.hash ? { contentHash: p.hash } : {}) })));
          void sendAll(batch.id, unsent.map((p) => p.clientKey));
        }
      }
    } catch {
      // No answer yet: the next time the connection is back, this runs again.
    }
    setReady(true);
  }, [orgId, sendAll, store, upsert]);

  // Which batches this phone began, known whether or not there is a connection to resume with.
  useEffect(() => {
    let live = true;
    void store.hereIds().then((ids) => live && setHere((current) => [...new Set([...current, ...ids])]));
    return () => void (live = false);
  }, [store]);

  useEffect(() => {
    if (!online || resumed.current) return;
    void resume();
  }, [online, resume]);

  /** Keeps the shrunk photos on the device, registers them on the batch, then sends them. Resolves once registered; `done` once sent. */
  const begin = useCallback(
    async (batchId: string, picked: readonly PickedPhoto[]): Promise<{ done: Promise<UploadOutcome> }> => {
      const stored: StoredBatchPhoto[] = await Promise.all(
        picked.map(async (photo) => ({ orgId, batchId, clientKey: photo.clientKey, file: photo.file, name: photo.name, type: photo.file.type, hash: await sha256HexOf(photo.file) })),
      );
      await store.putAll(stored);
      await store.markHere(batchId);
      setHere((current) => (current.includes(batchId) ? current : [...current, batchId]));
      for (const photo of stored) {
        held.current.set(photo.clientKey, photo);
        const shown = picked.find((p) => p.clientKey === photo.clientKey);
        upsert({ clientKey: photo.clientKey, name: photo.name, bytes: photo.file.size, preview: shown?.preview ?? "", status: TILE.WAITING });
      }
      try {
        await batchApiClient.registerPhotos(orgId, batchId, stored.map((p) => ({ clientKey: p.clientKey, ...(p.hash ? { contentHash: p.hash } : {}) })));
      } catch (error) {
        // Not on the batch, so not to be sent on a reopen either: they stay picked on the screen to try again.
        for (const photo of stored) {
          held.current.delete(photo.clientKey);
          await store.remove(batchId, photo.clientKey);
        }
        setLocal((current) => current.filter((p) => !stored.some((photo) => photo.clientKey === p.clientKey)));
        throw error;
      }
      return { done: sendAll(batchId, stored.map((p) => p.clientKey)) };
    },
    [orgId, sendAll, store, upsert],
  );

  /** "Try again": the photos that failed and are still on this device go up once more. */
  const retry = useCallback(
    (keys?: string[]) => {
      const failed = local.filter((photo) => photo.status === TILE.FAILED && (!keys || keys.includes(photo.clientKey))).map((photo) => photo.clientKey);
      const byBatch = new Map<string, string[]>();
      for (const key of failed) {
        const batchId = held.current.get(key)?.batchId;
        if (batchId) byBatch.set(batchId, [...(byBatch.get(batchId) ?? []), key]);
      }
      return Promise.all([...byBatch].map(([batchId, list]) => (list.forEach((key) => setStatus(key, TILE.WAITING)), sendAll(batchId, list))));
    },
    [local, sendAll, setStatus],
  );

  /** The batch moved on (sorted, closed): what the device kept for it goes. */
  const settle = useCallback(
    async (batchId: string) => {
      for (const [key, photo] of held.current) if (photo.batchId === batchId) held.current.delete(key);
      await store.clear(batchId);
      setHere((current) => current.filter((id) => id !== batchId));
      setLocal((current) => current.filter((photo) => held.current.has(photo.clientKey)));
    },
    [store],
  );

  const waiting = local.filter((p) => p.status !== TILE.UPLOADED && p.status !== TILE.FAILED).length;
  /** Resolves when everything queued so far has been tried. */
  const whenIdle = useCallback(() => chain.current.then(() => undefined), []);
  /** A shop with no code has no upload path the store will sign: say so before a batch is begun. */
  const canUpload = orgCode.trim() !== "";
  return { ready, local, here, online, canUpload, begin, retry, settle, whenIdle, minutesLeft: minutesLeft(tookMs, waiting) };
}

export type BatchUploads = ReturnType<typeof useBatchUpload>;
