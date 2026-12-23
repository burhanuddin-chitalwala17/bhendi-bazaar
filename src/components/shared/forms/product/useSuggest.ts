"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { assistApiClient, SUGGEST_TIMEOUT_MS } from "@/components/listing/assistApiClient";
import { SUGGESTION_STATUS, type SuggestionResultDTO } from "@server/listing/assist.types";
import { failureOf, isTimeout, PANEL, photoGate, SLOW_AFTER_MS, type PanelKind, type PanelState, type PhotoCounts } from "./assist-panel";

/** What making sure the product exists on the server came to (a new form has none until its first save). */
export const PREPARED = { READY: "ready", OFFLINE: "offline", BLOCKED: "blocked" } as const;
export type Prepared = { kind: typeof PREPARED.READY; id: string } | { kind: typeof PREPARED.OFFLINE } | { kind: typeof PREPARED.BLOCKED };

interface Options {
  orgId: string;
  team: boolean;
  online: boolean;
  /** Read at the tap, so the count is the gallery's of that moment. */
  photos: () => PhotoCounts;
  /** Photographs going up now: a tap waits for this to reach zero (A13). */
  uploading: number;
  /** Saves what was typed and names the product, so the server reads its own photos. */
  prepare: () => Promise<Prepared>;
  /** An ask is out: touches from here on are the org's (Q31). */
  onBegin: () => void;
  onEnd: () => void;
  onResult: (result: SuggestionResultDTO) => void;
  /** The ask ended with no answer in time: the server may still have filled the draft (D8). */
  onTimeout: () => void;
  onFinished: (kind: PanelKind) => void;
  refreshUsage: () => void;
}

const FROM_STATUS: Record<SuggestionResultDTO["status"], PanelKind> = {
  [SUGGESTION_STATUS.WRITTEN]: PANEL.DONE,
  [SUGGESTION_STATUS.NOTHING_USABLE]: PANEL.NOTHING_USABLE,
  [SUGGESTION_STATUS.UNAVAILABLE]: PANEL.FAILED,
  [SUGGESTION_STATUS.PHOTO_REFUSED]: PANEL.PHOTO_REFUSED,
  [SUGGESTION_STATUS.PHOTOS_CHANGED]: PANEL.PHOTOS_CHANGED,
};

/**
 * One ask for a suggestion (ai-listing-assist ux.md W1, W2): the notes, the tap's `askId`, the 15-second wait from the
 * tap, and what the panel says. The id is kept when no answer came back at all (a dropped connection or a timeout), so
 * trying again replays that ask instead of counting a second (Q36); any answer from the server ends it. Leaving the form
 * aborts the call, so nothing is applied (D7).
 */
export function useSuggest(options: Options) {
  const [panel, setPanel] = useState<PanelState>({ kind: PANEL.IDLE });
  const [notes, setNotes] = useState("");
  const [slow, setSlow] = useState(false);
  const latest = useRef(options);
  latest.current = options;
  const notesNow = useRef(notes);
  notesNow.current = notes;
  const askId = useRef<string | null>(null);
  const running = useRef(false);
  const controller = useRef<AbortController | null>(null);

  /** The video read the next ask follows (video-input D6): kept until an answer, so Try again still names it. */
  const following = useRef<string | null>(null);

  /** `follow` names the video read this ask writes again from, and `notes` the words to send in place of the box's (video-input D6). */
  const ask = useCallback(async (extra?: { follow?: string; notes?: string }) => {
    const o = latest.current;
    if (running.current) return;
    if (!o.online) {
      setPanel({ kind: PANEL.OFFLINE });
      return;
    }
    const gate = photoGate(o.photos());
    if (gate) {
      setPanel({ kind: gate });
      return;
    }
    if (extra?.follow) following.current = extra.follow;
    running.current = true;
    o.onBegin();
    const abort = new AbortController();
    controller.current = abort;
    const startedAt = Date.now();
    setPanel({ kind: PANEL.WRITING });
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    o.refreshUsage();
    let finished: PanelKind = PANEL.IDLE;
    try {
      const prepared = await o.prepare();
      if (abort.signal.aborted) return;
      if (prepared.kind === PREPARED.OFFLINE) {
        finished = PANEL.OFFLINE;
        return;
      }
      if (prepared.kind === PREPARED.BLOCKED) return;
      askId.current ??= crypto.randomUUID();
      const left = Math.max(1_000, SUGGEST_TIMEOUT_MS - (Date.now() - startedAt));
      const result = await assistApiClient.suggest(o.orgId, prepared.id, { askId: askId.current, notes: extra?.notes ?? notesNow.current, ...(following.current ? { readId: following.current } : {}) }, o.team, abort.signal, left);
      askId.current = null;
      following.current = null;
      if (abort.signal.aborted) return;
      o.onResult(result);
      finished = FROM_STATUS[result.status];
    } catch (error) {
      if (abort.signal.aborted) return;
      // Only an ask nothing answered is kept for a retry; a refusal or a result is final (Q36).
      if (!(error instanceof ApiError) || error.status !== 0) {
        askId.current = null;
        following.current = null;
      }
      const state = failureOf(error);
      if (isTimeout(error)) o.onTimeout();
      finished = state.kind;
      setPanel(state);
    } finally {
      clearTimeout(timer);
      running.current = false;
      latest.current.onEnd();
      if (!abort.signal.aborted) {
        setSlow(false);
        if (finished !== PANEL.IDLE) {
          latest.current.onFinished(finished);
          setPanel((current) => (current.kind === PANEL.WRITING ? { kind: finished } : current));
        } else setPanel((current) => (current.kind === PANEL.WRITING ? { kind: PANEL.IDLE } : current));
      }
    }
  }, []);

  // A tap while a photo uploads waits, then writing starts by itself (A13).
  useEffect(() => {
    if (panel.kind === PANEL.WAITING_UPLOAD && options.uploading === 0) void ask();
  }, [panel.kind, options.uploading, ask]);

  useEffect(() => () => controller.current?.abort(), []);

  const close = useCallback(() => setPanel({ kind: PANEL.IDLE }), []);
  /** A state the panel is put in from outside an ask: a use of a video whose photos changed (video-input D6). */
  const show = useCallback((kind: PanelKind) => setPanel({ kind }), []);
  return { panel, notes, setNotes, slow, ask, close, show, running: panel.kind === PANEL.WRITING };
}
