"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { OFFLINE_MESSAGE, TRANSFER_TIMEOUT_MS, withTimeout } from "@/lib/api-client";
import { browserVideoBackend, createVideoStore, type VideoStore, type WaitingVideo } from "@/lib/offline/video-store";
import { VIDEO_PART_BYTES, VIDEO_READ_STATE } from "@server/content/video/video.constants";
import type { EnsuredProduct } from "@/components/listing/voice/useVoiceNotes";
import { videoApiClient } from "./videoApiClient";
import { VIDEO_COPY } from "./video-copy";
import { SENT, sendParts, type PartDeps } from "./video-uploader";
import { minutesLeft } from "./video-checks";
import type { Shrunk } from "./useVideoShrink";
import type { PickedVideo } from "./useVideoPick";

export const UPLOAD = {
  IDLE: "idle",
  SHRINKING: "shrinking",
  UPLOADING: "uploading",
  PAUSED: "paused",
  FAILED: "failed",
  UNUSABLE: "unusable",
  REFUSED: "refused",
  /** The server has every part: reading is the watcher's from here. */
  SENT: "sent",
} as const;
export type UploadPhase = (typeof UPLOAD)[keyof typeof UPLOAD];

export interface UploadView {
  phase: UploadPhase;
  percent: number;
  minutes: number | null;
  resumed: boolean;
  message: string | null;
  /** The read this upload made or found. */
  readId: string | null;
}

const VIDEO_OFFLINE = VIDEO_COPY.sheet.offline;
const START: UploadView = { phase: UPLOAD.IDLE, percent: 0, minutes: null, resumed: false, message: null, readId: null };

interface Options {
  orgId: string;
  team: boolean;
  /** Who is signed in: a video on this phone is only ever sent as them. Empty where no session is. */
  userId: string;
  online: boolean;
  /** The product's id now, or null before the first save. */
  productId: string | null;
  /** Makes the draft when there is none (listing-drafts S2), saving what was typed. */
  ensure: () => Promise<EnsuredProduct>;
  /** Makes the picked video smaller on the phone (`shrinkVideo`); a test stands in. */
  shrink: (file: File, signal?: AbortSignal) => Promise<Shrunk>;
  store?: VideoStore;
  /** For a test's clock. */
  sleep?: (ms: number) => Promise<void>;
  /** Called once with the read's id when every part is up. */
  onSent?: (readId: string) => void;
}

const isOffline = (error: unknown) => error instanceof ApiError && error.status === 0 && error.message === OFFLINE_MESSAGE;
const waitOnline = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (typeof window === "undefined" || navigator.onLine !== false || signal.aborted) return resolve();
    const done = () => {
      window.removeEventListener("online", done);
      signal.removeEventListener("abort", done);
      resolve();
    };
    window.addEventListener("online", done);
    signal.addEventListener("abort", done);
  });

/**
 * One video's trip from the sheet to the server (video-input D2, D3, Q8, Q14): made smaller on the phone, kept there, the read
 * created (which counts and reserves), the parts sent in order with three tries each, and finished. A closed app picks the file up
 * again from the phone's store the next time the product is open. Cancel before the queue deletes the read and the file.
 */
export function useVideoUpload(options: Options) {
  const { orgId, team, userId } = options;
  const [view, setView] = useState<UploadView>(START);
  const store = useMemo(() => options.store ?? createVideoStore(browserVideoBackend()), [options.store]);
  const latest = useRef(options);
  latest.current = options;
  const alive = useRef(true);
  const running = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const cancelled = useRef(false);
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abort.current?.abort();
    };
  }, []);

  const show = useCallback((next: Partial<UploadView>) => {
    if (!alive.current) return;
    const merged = { ...viewRef.current, ...next };
    viewRef.current = merged;
    setView(merged);
  }, []);

  /**
   * The read goes back; with no connection the phone remembers it owes the cancel and sends it when it can (D3). A cancel the server
   * has no read for any more is done, not owed.
   */
  const giveBack = useCallback(
    async (productId: string, readId: string) => {
      try {
        return await videoApiClient.cancel(orgId, productId, readId, team);
      } catch (error) {
        if (!(error instanceof ApiError && [403, 404].includes(error.status))) await store.oweCancel({ userId, productId, readId, orgId, team });
        return null;
      }
    },
    [orgId, team, userId, store],
  );

  /** The create (once), then every part, then `uploaded`. A cut-off ends in a state the line can show, the file still on the phone. */
  const drive = useCallback(
    async (held: WaitingVideo, resumed: boolean) => {
      if (running.current) return;
      running.current = true;
      cancelled.current = false;
      const controller = new AbortController();
      abort.current = controller;
      const o = latest.current;
      const sleep = o.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
      const startedAt = Date.now();
      let firstSent: number | null = null;
      try {
        // A fresh send stays "Making it smaller" until the create has counted and reserved it (Q14): a refusal then spends no data.
        if (held.readId || resumed) show({ phase: UPLOAD.UPLOADING, resumed, message: null });
        let readId = held.readId ?? null;
        if (!readId) {
          const made = await videoApiClient.create(orgId, held.productId, { askId: held.askId, mime: held.mime, durationMs: held.durationMs, bytes: held.blob.size, showToBuyers: held.showToBuyers }, team, controller.signal);
          readId = made.readId;
          await store.patch(userId, held.productId, { readId });
          if (cancelled.current) {
            // Cancel raced the create: the read exists now, so it goes back too.
            await store.delete(userId, held.productId);
            await giveBack(held.productId, readId);
            return;
          }
        }
        show({ readId, phase: UPLOAD.UPLOADING, message: null });
        const deps: PartDeps = {
          links: (n) => videoApiClient.parts(orgId, held.productId, readId!, [n], team, controller.signal),
          put: (url, bytes) => videoApiClient.putPart(url, bytes, withTimeout(controller.signal, TRANSFER_TIMEOUT_MS)),
          online: () => typeof navigator === "undefined" || navigator.onLine !== false,
          waitOnline: () => waitOnline(controller.signal),
          sleep,
          cancelled: () => cancelled.current || controller.signal.aborted,
          onProgress: (sent, total) => {
            firstSent ??= sent;
            const seconds = (Date.now() - startedAt) / 1000;
            const rate = seconds > 0 ? (sent - firstSent) / seconds : 0;
            show({ percent: Math.min(99, Math.floor((sent / total) * 100)), minutes: minutesLeft(total - sent, rate) });
          },
          onPaused: (paused) => (cancelled.current || controller.signal.aborted ? undefined : show({ phase: paused ? UPLOAD.PAUSED : UPLOAD.UPLOADING })),
        };
        const result = await sendParts(held.blob, VIDEO_PART_BYTES, deps);
        if (result === SENT.CANCELLED) return;
        if (result === SENT.REFUSED) {
          // The read is gone or no longer takes parts (a resumed upload the server refuses): the file is no use, so the terminal line.
          await store.delete(userId, held.productId);
          return show({ phase: UPLOAD.UNUSABLE, minutes: null });
        }
        if (result === SENT.FAILED) return show({ phase: UPLOAD.FAILED, minutes: null });
        const done = await videoApiClient.uploaded(orgId, held.productId, readId, team, controller.signal);
        if (done.state === VIDEO_READ_STATE.FAILED_FINAL) {
          await store.delete(userId, held.productId);
          return show({ phase: UPLOAD.UNUSABLE, percent: 100, minutes: null });
        }
        show({ phase: UPLOAD.SENT, percent: 100, minutes: null });
        latest.current.onSent?.(readId);
      } catch (error) {
        if (controller.signal.aborted || cancelled.current) return;
        if (isOffline(error)) return show({ phase: UPLOAD.PAUSED, minutes: null });
        if (error instanceof ApiError && !viewRef.current.readId && [409, 422, 429, 503].includes(error.status)) {
          // Refused at the create: nothing was reserved, so the file goes (ux.md D2 Refused).
          await store.delete(userId, held.productId);
          return show({ phase: UPLOAD.REFUSED, message: error.message });
        }
        show({ phase: UPLOAD.FAILED, minutes: null });
      } finally {
        running.current = false;
      }
    },
    [orgId, team, userId, store, show, giveBack],
  );

  /** Use this video: onto the phone (smaller, if it can be), then on its way. A new tap is a new ask id (D3). */
  const submit = useCallback(
    async (picked: PickedVideo, showToBuyers: boolean) => {
      if (running.current) return;
      const o = latest.current;
      cancelled.current = false;
      const controller = new AbortController();
      abort.current = controller;
      running.current = true;
      show({ ...START, phase: UPLOAD.SHRINKING });
      let held: WaitingVideo | null = null;
      try {
        const ensured = await o.ensure();
        if (controller.signal.aborted) return;
        if (ensured.kind !== "ready") return show({ phase: UPLOAD.REFUSED, message: ensured.kind === "offline" ? VIDEO_OFFLINE : null });
        const made = await o.shrink(picked.file, controller.signal);
        if (controller.signal.aborted || cancelled.current) return;
        const mime = made.shrunk ? made.mime : picked.mime;
        held = { key: "", savedAt: Date.now(), userId, productId: ensured.id, blob: made.blob, mime, durationMs: picked.durationMs, showToBuyers, askId: crypto.randomUUID() };
        await store.put({ userId, productId: ensured.id, blob: made.blob, mime, durationMs: picked.durationMs, showToBuyers, askId: held.askId });
        if (controller.signal.aborted || cancelled.current) {
          await store.delete(userId, ensured.id);
          return;
        }
      } catch {
        if (!controller.signal.aborted) show({ phase: UPLOAD.FAILED });
        return;
      } finally {
        running.current = false;
      }
      if (held && !cancelled.current) await drive(held, false);
    },
    [userId, store, show, drive],
  );

  /** Cancel before the video is queued: the read and its money go back, the file leaves the phone (D3). */
  const cancel = useCallback(async () => {
    cancelled.current = true;
    abort.current?.abort();
    const productId = latest.current.productId;
    const readId = viewRef.current.readId;
    show({ ...START });
    if (!productId) return;
    await store.delete(userId, productId);
    if (!readId) return;
    // A racing `uploaded` wins: the read goes on and the watcher shows it.
    const out = await giveBack(productId, readId);
    if (out && !out.cancelled) {
      show({ phase: UPLOAD.SENT, readId, percent: 100 });
      latest.current.onSent?.(readId);
    }
  }, [userId, store, show, giveBack]);

  /** Try again after three failed tries: the same file, from the parts the store already holds. */
  const tryAgain = useCallback(async () => {
    const productId = latest.current.productId;
    if (!productId) return;
    const held = await store.get(userId, productId);
    if (!held) return show({ phase: UPLOAD.UNUSABLE });
    await drive(held, false);
  }, [userId, store, show, drive]);

  /** Where the file is on the phone, for a read that failed passing and is asked again (D8). */
  const restart = useCallback(
    async (readId: string): Promise<boolean> => {
      const productId = latest.current.productId;
      if (!productId) return false;
      const out = await videoApiClient.retry(orgId, productId, readId, team);
      if (out.state === VIDEO_READ_STATE.WAITING_UPLOAD) {
        const held = await store.get(userId, productId);
        if (!held) return false;
        await store.patch(userId, productId, { readId: out.readId });
        await drive({ ...held, readId: out.readId }, false);
      } else show({ phase: UPLOAD.SENT, readId: out.readId });
      return true;
    },
    [orgId, team, userId, store, show, drive],
  );

  const dismiss = useCallback(async () => {
    const productId = latest.current.productId;
    show({ ...START });
    if (productId) await store.delete(userId, productId);
  }, [userId, store, show]);

  /** The file's work is done with: the read ended, so the phone lets go (D2). */
  const release = useCallback(async () => {
    const productId = latest.current.productId;
    if (productId) await store.delete(userId, productId);
  }, [userId, store]);

  // A Cancel taken offline is sent when the connection is back or the app next opens; the server's cancel is idempotent (D3).
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const sweep = async () => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      for (const owed of await store.owedCancels(userId)) {
        if (!live) return;
        try {
          await videoApiClient.cancel(owed.orgId, owed.productId, owed.readId, owed.team);
        } catch (error) {
          if (!(error instanceof ApiError && [403, 404].includes(error.status))) continue;
        }
        await store.settleCancel(userId, owed.productId, owed.readId);
      }
    };
    if (options.online) void sweep();
    // The browser's own word that the connection is back, for a screen that has not yet re-rendered with it.
    const back = () => void sweep();
    window.addEventListener("online", back);
    return () => {
      live = false;
      window.removeEventListener("online", back);
    };
  }, [options.online, userId, store]);

  // What a closed page or a lost connection left: picked up where it stopped when the product is opened online, by the same
  // person on this phone (D2, Q8).
  const productKey = options.productId;
  useEffect(() => {
    if (!options.online || !userId || !productKey) return;
    let live = true;
    void (async () => {
      const held = await store.get(userId, productKey);
      if (!live || !held || running.current) return;
      if (held.readId) {
        const now = await videoApiClient.read(orgId, productKey, held.readId, team).catch((error: unknown) => (error instanceof ApiError && error.status === 404 ? null : undefined));
        if (!live) return;
        if (now === null) return void (await store.delete(userId, productKey));
        if (now && now.state !== VIDEO_READ_STATE.WAITING_UPLOAD) {
          // The read is past its upload: the watcher shows it, and the phone lets go of the file (D2).
          await store.delete(userId, productKey);
          return;
        }
      }
      void drive(held, true);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the pick-up is made once per product and connection
  }, [options.online, userId, productKey]);

  return { view, submit, cancel, tryAgain, restart, dismiss, release, busy: [UPLOAD.SHRINKING, UPLOAD.UPLOADING, UPLOAD.PAUSED, UPLOAD.FAILED].includes(view.phase as never) };
}
export type VideoUpload = ReturnType<typeof useVideoUpload>;
