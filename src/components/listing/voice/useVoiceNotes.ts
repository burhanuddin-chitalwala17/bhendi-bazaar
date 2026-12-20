"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { OFFLINE_MESSAGE } from "@/lib/api-client";
import { browserVoiceBackend, createVoiceStore, waitingKey, type VoiceStore, type WaitingNote } from "@/lib/offline/draft-store";
import { VOICE_FAILURE, VOICE_STATE, type VoiceBox } from "@server/content/voice/voice.constants";
import type { HeardNumber, VoiceDeliveryDTO, VoiceNoteDTO } from "@server/content/voice/voice.types";
import { voiceApiClient } from "./voiceApiClient";
import type { Recording } from "./voice-recorder";

/** Where a box's note is: nothing, waiting on the phone, writing out, or ended (ux.md V3). */
export const VOICE_STATUS = {
  IDLE: "idle",
  WAITING_OFFLINE: "waiting_offline",
  WAITING_DRAFT: "waiting_draft",
  WRITING: "writing",
  TRY_AGAIN: "try_again",
  NOTHING_HEARD: "nothing_heard",
  TOO_NOISY: "too_noisy",
  CANNOT: "cannot",
  REFUSED: "refused",
} as const;
export type VoiceStatus = (typeof VOICE_STATUS)[keyof typeof VOICE_STATUS];

export interface VoiceView {
  status: VoiceStatus;
  /** The server's own words for a refusal. */
  message?: string;
}

/** What the box is given when a note's words land (the words are typed words from here, R4). */
export interface VoiceWords {
  text: string;
  numbers: HeardNumber[];
  partial: boolean;
  contactHeard: boolean;
}

/** Two seconds a read for the first two minutes, then every fifteen (trd D6); past ten seconds the box says it is slow. */
export const POLL_FAST_MS = 2_000;
export const POLL_SLOW_MS = 15_000;
export const FAST_READS = 60;
export const SLOW_AFTER_MS = 10_000;

/** Whether the product exists on the server yet; a new form has none until its first save. */
export type EnsuredProduct = { kind: "ready"; id: string } | { kind: "offline" } | { kind: "blocked" };

interface Options {
  orgId: string;
  team: boolean;
  /** Who is signed in: a note on this phone is only ever sent as them (Q11). Empty where no session is. */
  userId: string;
  online: boolean;
  box: VoiceBox;
  factKey?: string | null;
  /** The product's id now, or null before the first save. */
  productId: string | null;
  /** Makes sure the product exists on the server, saving what was typed. */
  ensure: () => Promise<EnsuredProduct>;
  onWords: (words: VoiceWords) => void;
  store?: VoiceStore;
  /** For a test's clock. */
  pollMs?: { fast: number; slow: number };
}

const isOffline = (error: unknown) => error instanceof ApiError && error.status === 0 && error.message === OFFLINE_MESSAGE;

/**
 * A spoken note after the recorder: kept on the phone, sent when the product exists and there is a connection, polled until
 * its words are written out, then received once and handed to the box (voice-input D3, D6; Q11, Q14, Q16, Q17). It holds the
 * state of ONE box; the words are the box's to place.
 */
export function useVoiceNotes(options: Options) {
  const { orgId, team, userId, box } = options;
  const factKey = options.factKey ?? null;
  const [view, setView] = useState<VoiceView>({ status: VOICE_STATUS.IDLE });
  const [slow, setSlow] = useState(false);
  const store = useMemo(() => options.store ?? createVoiceStore(browserVoiceBackend()), [options.store]);
  const latest = useRef(options);
  latest.current = options;
  const running = useRef(false);
  const alive = useRef(true);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abort.current?.abort();
    };
  }, []);

  const show = useCallback((next: VoiceView) => alive.current && setView(next), []);
  const queueKey = () => latest.current.productId ?? waitingKey(orgId);

  /** The words, once, to the first device that asks (D6). */
  const receive = useCallback(
    async (note: VoiceNoteDTO, productId: string, held: WaitingNote | undefined, signal: AbortSignal) => {
      if (!alive.current || signal.aborted) return;
      const out: VoiceDeliveryDTO = await voiceApiClient.delivered(orgId, productId, note.id, team, signal);
      if (held) await store.delete(userId, held.productId, box, factKey);
      if (out.delivered && out.text && alive.current) latest.current.onWords({ text: out.text, numbers: out.numbers, partial: out.partial, contactHeard: out.contactHeard });
      show({ status: VOICE_STATUS.IDLE });
    },
    [orgId, team, userId, box, factKey, store, show],
  );

  /** Ask after a note until it ends; the answer maps to the box's state (ux.md V3). Returns the final note. */
  const poll = useCallback(
    async (noteId: string, productId: string, signal: AbortSignal): Promise<VoiceNoteDTO | null> => {
      const { fast, slow: slowMs } = latest.current.pollMs ?? { fast: POLL_FAST_MS, slow: POLL_SLOW_MS };
      for (let reads = 0; !signal.aborted; reads += 1) {
        const note = await voiceApiClient.state(orgId, productId, noteId, team, signal);
        if (note.state === VOICE_STATE.DONE || note.state === VOICE_STATE.FAILED_FINAL || note.state === VOICE_STATE.FAILED_PASSING || note.state === VOICE_STATE.REFUSED) return note;
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, reads < FAST_READS ? fast : slowMs);
          signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
        });
      }
      return null;
    },
    [orgId, team],
  );

  /** One note's whole trip. A cut-off ends in a state the box can show; the recording stays on the phone for it. */
  const drive = useCallback(
    async (held: WaitingNote) => {
      if (running.current) return;
      const o = latest.current;
      if (!o.online) return show({ status: VOICE_STATUS.WAITING_OFFLINE });
      running.current = true;
      const controller = new AbortController();
      abort.current = controller;
      const slowTimer = setTimeout(() => alive.current && setSlow(true), SLOW_AFTER_MS);
      try {
        show({ status: VOICE_STATUS.WRITING });
        const ensured = await o.ensure();
        if (ensured.kind !== "ready") return show({ status: ensured.kind === "offline" ? VOICE_STATUS.WAITING_OFFLINE : VOICE_STATUS.WAITING_DRAFT });
        const productId = ensured.id;
        if (held.productId !== productId) {
          await store.move(userId, held.productId, productId);
          held = { ...held, productId };
        }
        const { signal } = controller;
        let noteId = held.noteId;
        // A note made before: where is it? One still waiting on its upload gets the recording put again while its link lives.
        if (noteId) {
          const known = await voiceApiClient.state(orgId, productId, noteId, team, signal).catch((error) => {
            if (error instanceof ApiError && error.status === 404) return null;
            throw error;
          });
          if (known?.state === VOICE_STATE.WAITING_UPLOAD) {
            if (held.uploadUrl && held.linkUntil && held.linkUntil > Date.now()) {
              await voiceApiClient.upload(held.uploadUrl, held.contentType ?? held.mime, held.blob, signal);
              await voiceApiClient.uploaded(orgId, productId, noteId, team, signal);
            } else noteId = undefined;
          } else if (!known) noteId = undefined;
        }
        if (!noteId) {
          const made = await voiceApiClient.create(orgId, productId, { box, factKey, mime: held.mime, durationMs: held.durationMs, bytes: held.blob.size }, team, signal);
          noteId = made.noteId;
          await store.patch(userId, productId, box, factKey, { noteId, uploadUrl: made.uploadUrl, contentType: made.contentType, linkUntil: Date.now() + made.expiresInSeconds * 1000 - 5_000 });
          await voiceApiClient.upload(made.uploadUrl, made.contentType, held.blob, signal);
          await voiceApiClient.uploaded(orgId, productId, noteId, team, signal);
        }
        const done = await poll(noteId, productId, signal);
        if (!done || !alive.current) return;
        if (done.state === VOICE_STATE.DONE) return await receive(done, productId, held, signal);
        if (done.state === VOICE_STATE.FAILED_PASSING) {
          await store.patch(userId, productId, box, factKey, { failed: true });
          return show({ status: VOICE_STATUS.TRY_AGAIN });
        }
        // Final: nothing more to do with the recording (Q14).
        await store.delete(userId, productId, box, factKey);
        if (done.failure === VOICE_FAILURE.NOTHING_HEARD) show({ status: VOICE_STATUS.NOTHING_HEARD });
        else if (done.failure === VOICE_FAILURE.TOO_NOISY) show({ status: VOICE_STATUS.TOO_NOISY });
        else show({ status: VOICE_STATUS.CANNOT });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (isOffline(error)) return show({ status: VOICE_STATUS.WAITING_OFFLINE });
        if (error instanceof ApiError && error.status === 429) {
          // A limit between recording and sending: the recording is deleted from the phone (ux.md V3 Refused).
          await store.delete(userId, held.productId, box, factKey);
          return show({ status: VOICE_STATUS.REFUSED, message: error.message });
        }
        show({ status: VOICE_STATUS.TRY_AGAIN });
      } finally {
        clearTimeout(slowTimer);
        if (alive.current) setSlow(false);
        running.current = false;
      }
    },
    [orgId, team, userId, box, factKey, store, show, poll, receive],
  );

  /** A new recording: onto the phone first, then on its way (D3). */
  const submit = useCallback(
    async (recording: Recording) => {
      const note: Omit<WaitingNote, "key" | "savedAt"> = { userId, productId: queueKey(), box, factKey, blob: recording.blob, mime: recording.mime, durationMs: recording.durationMs };
      await store.put(note);
      const held = await store.get(userId, note.productId, box, factKey);
      // No store (a private window, no session): the note still goes, from memory.
      await drive(held ?? { ...note, key: "", savedAt: Date.now() });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `queueKey` reads the product's id at the moment of sending
    [userId, box, factKey, store, drive],
  );

  /** Try again sends the phone's own copy as a new note, never beside one that may still answer (Q16). */
  const retry = useCallback(async () => {
    const held = await store.get(userId, queueKey(), box, factKey);
    if (!held) return show({ status: VOICE_STATUS.IDLE });
    await store.patch(userId, held.productId, box, factKey, { failed: false });
    const { noteId: _gone, uploadUrl: _link, linkUntil: _until, ...fresh } = held;
    await store.put({ ...fresh, userId, productId: held.productId, box, factKey });
    await drive({ ...fresh, key: held.key, savedAt: held.savedAt });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, box, factKey, store, drive, show]);

  const close = useCallback(() => show({ status: VOICE_STATUS.IDLE }), [show]);

  /** The recording is not wanted any more: gone from the phone (Q14). */
  const drop = useCallback(async () => {
    await store.delete(userId, queueKey(), box, factKey);
    show({ status: VOICE_STATUS.IDLE });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, box, factKey, store, show]);

  // What a closed page or a lost connection left: sent when the product is opened online, by the same person on this phone (Q11);
  // and words written out while this page was away, from any device (Q17).
  const productKey = options.productId ?? waitingKey(orgId);
  useEffect(() => {
    if (!options.online || !userId) return;
    let live = true;
    let sweep: AbortController | null = null;
    void (async () => {
      // A note made before the product had an id waits under the shop's key until a save gives it one.
      const held = (await store.get(userId, productKey, box, factKey)) ?? (options.productId ? await store.get(userId, waitingKey(orgId), box, factKey) : undefined);
      if (live && held && !held.failed) void drive(held);
      else if (live && !held && options.productId && !running.current) {
        const controller = new AbortController();
        sweep = controller;
        const waiting = await voiceApiClient.undelivered(orgId, options.productId, box, factKey, team, controller.signal).catch(() => []);
        for (const note of waiting) {
          if (!live) break;
          await receive(note, options.productId, undefined, controller.signal).catch(() => undefined);
        }
      } else if (live && held?.failed) show({ status: VOICE_STATUS.TRY_AGAIN });
    })();
    return () => {
      live = false;
      sweep?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the trip is made once per product, box and connection
  }, [options.online, userId, productKey, box, factKey]);

  /** A note is on its way, waiting on the phone or to be tried again: a new recording would overwrite it (Q14, Q16). */
  const holding = [VOICE_STATUS.WRITING, VOICE_STATUS.WAITING_OFFLINE, VOICE_STATUS.WAITING_DRAFT, VOICE_STATUS.TRY_AGAIN].includes(view.status as never);
  return { view, slow, holding, writing: view.status === VOICE_STATUS.WRITING, submit, retry, close, drop };
}
export type VoiceNotes = ReturnType<typeof useVoiceNotes>;
