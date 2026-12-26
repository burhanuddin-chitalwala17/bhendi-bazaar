"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { ProductFormInput } from "@/components/product/console/types";
import type { ProductsApiClient } from "@/components/product/console/productsApiClient";
import { ApiError } from "@/lib/api-error";
import { DRAFT_MESSAGE, type DraftStep, type PutOnSaleResult } from "@server/catalog/product-draft.types";
import { browserBackend, createDraftStore, waitingKey, type DraftChanges, type DraftStore } from "@/lib/offline/draft-store";
import type { ProductTypeRecord } from "@server/listing/product-type.types";
import { baseline, changedFields, DRAFT_FORM_FIELDS, draftPayload, marked } from "./draft-payload";
import { editConflictOf, EDIT_CONFLICT } from "./edit-overview";

/** Seconds of quiet before an autosave goes (listing-drafts D15): never per keystroke. */
export const AUTOSAVE_QUIET_MS = 3000;
/** The save line's age and an offline retry are checked this often. */
const TICK_MS = 30_000;
/** The most active seconds one call may carry (D10). */
const SECONDS_CAP = 900;

export const SAVE_STATE = {
  IDLE: "idle",
  SAVING: "saving",
  SAVED: "saved",
  OFFLINE: "offline",
  REFUSED: "refused",
} as const;
export type SaveState = (typeof SAVE_STATE)[keyof typeof SAVE_STATE];

/** What a refusal that is not a field's means for the screen (ux.md S2 Refused). */
export const DRAFT_GONE = { REMOVED: "removed", ON_SALE: "on_sale" } as const;
export type DraftGone = (typeof DRAFT_GONE)[keyof typeof DRAFT_GONE];

/** How a flush ended: sent, part refused at its field, kept on the device to wait, or stopped by the screen's own notice. */
export const FLUSH = { DONE: "done", REFUSED: "refused", OFFLINE: "offline", STOPPED: "stopped" } as const;
export type FlushOutcome = (typeof FLUSH)[keyof typeof FLUSH];

/** The form, as the hook needs it: its values and the way to put a reason under a field. */
export interface DraftFormHandle {
  getValues: () => ProductFormInput;
  setError: (field: never, error: { type: string; message: string }) => void;
  clearErrors: (field: never) => void;
}

interface Options {
  /** False for a product on sale: it is saved by its own edit, and none of this hook's listeners or queue run (listing-drafts D13). */
  enabled: boolean;
  /** The draft's id; null until the first change makes one. */
  draftId: string | null;
  orgId: string;
  /** Shared with the edit rebase: the version the next save claims, adopted from each answer. */
  versionRef: MutableRefObject<number>;
  api: ProductsApiClient;
  form: DraftFormHandle;
  /** The values the form opened with, which a change is measured against. */
  opened: ProductFormInput;
  /** The draft already holds stock rows: only then is the form's stock a recorded value, not the untouched zero (R4, A5). */
  stockRecorded: boolean;
  step: DraftStep;
  productType: ProductTypeRecord | null;
  /** Start from one of the shop's own products: the server brings what was not changed (R1, A10). */
  copyFromId?: string;
  /** The team's reason, read when a save or Put on sale goes, so the shop can read it. */
  getReason?: () => string;
  /** False until a draft may be made (the team has said why); typing waits on the device meanwhile. */
  canCreate: () => boolean;
  /** The draft exists now: the screen moves to its own address. */
  onCreated: (id: string) => void;
  /** Whether the stock box has been touched, so an untouched zero is never a recorded row (R4). */
  stockTouched: () => boolean;
  /** A version race: the screen reads the newest copy and lays the shop's changes back (R16). */
  onConflict: (error: ApiError, mine: ProductFormInput, changed: string[]) => void;
  onGone: (why: DraftGone, message: string) => void;
  /** A save went through: a conflict's notice has been carried on from (ux.md S2 Refused). */
  onSaved?: () => void;
  takeSeconds: (cap?: number) => number;
  giveSeconds: (count: number) => void;
  /** The marks a save of these fields carries: the ones still holding a suggestion ("Use this", ai-listing-assist D15). */
  marksFor?: (fields: readonly string[]) => Record<string, string>;
  /** Injected for a test; the browser's IndexedDB otherwise. */
  store?: DraftStore;
  isOnline?: () => boolean;
}

/**
 * The form's autosave (listing-drafts D15, D17): changed fields go out when a field loses focus, the step changes or
 * three quiet seconds pass, one request in flight and later changes coalescing behind it. A save that cannot reach the
 * server waits on the device (typing in IndexedDB) and goes when the connection returns; a field the server refused
 * waits alone, so the rest are sent again at once without it (R15). It adopts each answer's version, so its own saves
 * never conflict (product-form Q35 as amended).
 */
export function useDraftAutosave(options: Options) {
  const latest = useRef(options);
  latest.current = options;

  const store = useMemo(() => options.store ?? createDraftStore(browserBackend()), [options.store]);
  const [state, setState] = useState<SaveState>(SAVE_STATE.IDLE);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [refusedFields, setRefusedFields] = useState<string[]>([]);
  const [, setTick] = useState(0);

  const id = useRef<string | null>(options.draftId);
  /** What the server holds for each field, in the payload's shape. */
  const taken = useRef<Record<string, unknown>>(baseline(options.opened, { stockTouched: options.stockRecorded, productType: options.productType }));
  const refused = useRef(new Map<string, string>());
  /** This create's own id, sent with every try: a retry after a timeout cannot make a second draft (the server answers the first). */
  const createId = useRef<string | null>(null);
  /** The first create that may have landed: only its fields are known to be on the server if a retry is answered by that draft. */
  const attempted = useRef<Record<string, unknown> | null>(null);
  const inFlight = useRef<Promise<FlushOutcome> | null>(null);
  const dirty = useRef(false);
  const stepWas = useRef<DraftStep>(options.step);
  const quiet = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const gone = useRef(false);
  const online = () => (latest.current.isOnline ?? (() => typeof navigator === "undefined" || navigator.onLine !== false))();
  const key = () => id.current ?? waitingKey(latest.current.orgId);
  const publishRefused = () => setRefusedFields([...refused.current.keys()]);

  /** The shop's changes are on the device already; what the failure means decides the line (ux.md S2). */
  const failed = async (error: unknown, body: Record<string, unknown>, values: ProductFormInput): Promise<FlushOutcome> => {
    const o = latest.current;
    if (!(error instanceof ApiError) || error.status === 0) {
      // The network, or a timeout that may still land: keep what was typed and try again (A14).
      setState(SAVE_STATE.OFFLINE);
      return FLUSH.OFFLINE;
    }
    if (editConflictOf(error) === EDIT_CONFLICT.VERSION) {
      // The changes stay queued: they are the shop's own, laid back over the newest copy and sent against it (A15).
      await store.setNotice(key(), error.message);
      o.onConflict(error, values, Object.keys(body));
      setState(SAVE_STATE.IDLE);
      return FLUSH.STOPPED;
    }
    if (error.status === 404 && error.message === DRAFT_MESSAGE.REMOVED) {
      gone.current = true;
      o.onGone(DRAFT_GONE.REMOVED, error.message);
      return FLUSH.STOPPED;
    }
    if (error.status === 409 && error.message === DRAFT_MESSAGE.PUT_ON_SALE_ELSEWHERE) {
      gone.current = true;
      o.onGone(DRAFT_GONE.ON_SALE, error.message);
      return FLUSH.STOPPED;
    }
    // A nested path (media.0.ref, stockLocations.0.quantity) belongs to its top-level field.
    const top = (path: string) => path.split(".")[0];
    const known = (path: string) => (DRAFT_FORM_FIELDS as readonly string[]).includes(top(path)) || top(path) === "reason";
    const fields = [...new Set(error.details.map((detail) => top(detail.path)).filter(known))];
    if (fields.length > 0) {
      // A refused save writes nothing: the reason goes under the field, and the others are sent again at once without it (hld.md D3).
      const now = draftPayload(values, fields, { stockTouched: o.stockTouched(), productType: o.productType });
      for (const detail of error.details) {
        if (!known(detail.path)) continue;
        o.form.setError(detail.path as never, { type: "server", message: detail.message });
        refused.current.set(top(detail.path), marked(now[top(detail.path)] ?? (values as unknown as Record<string, unknown>)[top(detail.path)]));
      }
      publishRefused();
      setState(SAVE_STATE.REFUSED);
      return FLUSH.REFUSED;
    }
    // Any other refusal is not a connection problem, so it is not retried forever as one: it stays "not saved" and
    // the shop's typing stays on the device until the next change tries again.
    setState(SAVE_STATE.REFUSED);
    return FLUSH.STOPPED;
  };

  /** One save of what is changed now. */
  const send = async (): Promise<FlushOutcome> => {
    const o = latest.current;
    if (gone.current) return FLUSH.STOPPED;
    const context = { stockTouched: o.stockTouched(), productType: o.productType };
    const values = o.form.getValues();
    const body = changedFields(values, taken.current, refused.current, context);
    const stepChanged = o.step !== stepWas.current;
    if (Object.keys(body).length === 0 && !(stepChanged && id.current)) {
      setState((current) => (current === SAVE_STATE.SAVING ? (id.current ? SAVE_STATE.SAVED : SAVE_STATE.IDLE) : current));
      return FLUSH.DONE;
    }
    // Typing is on the device before it is on the wire: a closed tab loses nothing (A14).
    if (Object.keys(body).length > 0) await store.setChanges(key(), body as DraftChanges);
    if (!id.current && !o.canCreate()) return FLUSH.STOPPED;
    if (!online()) {
      setState(SAVE_STATE.OFFLINE);
      return FLUSH.OFFLINE;
    }
    setState(SAVE_STATE.SAVING);
    const seconds = o.takeSeconds(SECONDS_CAP);
    const marks = o.marksFor?.(Object.keys(body));
    const call = { ...body, ...(marks && Object.keys(marks).length > 0 ? { suggestionMarks: marks } : {}), draftStep: o.step, ...(seconds > 0 ? { activeSeconds: seconds } : {}), ...(stepChanged ? { stepChanged: true } : {}) };
    try {
      const sentAs = id.current;
      const saved = sentAs
        ? await o.api.saveDraft(sentAs, { ...call, seenVersion: o.versionRef.current })
        : await o.api.createDraft({ ...call, clientId: (createId.current ??= crypto.randomUUID()), ...(o.copyFromId ? { copyFrom: o.copyFromId } : {}), ...(o.getReason?.() ? { reason: o.getReason?.() } : {}) });
      o.versionRef.current = Math.max(o.versionRef.current, saved.version);
      // A retry answered by the draft its first try made holds only that try's fields: the rest goes in the next save.
      const landed = !sentAs && attempted.current ? attempted.current : body;
      Object.assign(taken.current, landed);
      if (landed !== body) dirty.current = true;
      stepWas.current = o.step;
      for (const field of Object.keys(body)) refused.current.delete(field);
      publishRefused();
      setSavedAt(new Date());
      setState(refused.current.size > 0 ? SAVE_STATE.REFUSED : SAVE_STATE.SAVED);
      o.onSaved?.();
      if (!sentAs) {
        id.current = saved.id;
        await store.move(waitingKey(o.orgId), saved.id);
        await store.clearChanges(saved.id, landed as DraftChanges);
        o.onCreated(saved.id);
      } else {
        await store.clearChanges(sentAs, body as DraftChanges);
        await store.setNotice(sentAs, undefined);
      }
      return FLUSH.DONE;
    } catch (error) {
      o.giveSeconds(seconds);
      if (!id.current && (!(error instanceof ApiError) || error.mayHaveLanded)) attempted.current ??= body;
      return await failed(error, body, values);
    }
  };

  /** One request at a time; a change made while one is in flight is sent behind it, together with any others. */
  const flush = useCallback(async (): Promise<FlushOutcome> => {
    if (!latest.current.enabled) return FLUSH.DONE;
    clearTimeout(quiet.current);
    dirty.current = true;
    if (inFlight.current) {
      const joined = await inFlight.current;
      // What was typed while that request ran is the next one's; otherwise the joined request's own answer stands.
      return dirty.current ? flush() : joined;
    }
    const run = (async (): Promise<FlushOutcome> => {
      let last: FlushOutcome = FLUSH.DONE;
      while (dirty.current) {
        dirty.current = false;
        last = await send();
        if (last === FLUSH.OFFLINE || last === FLUSH.STOPPED) break;
        // A part refused writes nothing, so the rest goes again at once without it. The refused field is then left
        // out of the body, so the next round is either empty or refuses something new: it cannot spin.
        if (last === FLUSH.REFUSED) dirty.current = true;
      }
      // A field still refused is not saved, whatever the retry of the rest did: Put on sale must stop at it (Q20).
      return last === FLUSH.DONE && refused.current.size > 0 ? FLUSH.REFUSED : last;
    })().finally(() => {
      inFlight.current = null;
    });
    inFlight.current = run;
    return run;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `send` reads the latest options through the ref
  }, [store]);

  /** A field changed: send after three quiet seconds. */
  const touched = useCallback(() => {
    if (!latest.current.enabled) return;
    dirty.current = true;
    clearTimeout(quiet.current);
    quiet.current = setTimeout(() => void flush(), AUTOSAVE_QUIET_MS);
  }, [flush]);

  // The step changing is a reason to send now, and the only time completeness is asked for (D15).
  useEffect(() => {
    if (options.step !== stepWas.current) void flush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.step]);

  // The connection coming back sends what waited (A14); so does leaving the tab, as far as the browser allows.
  useEffect(() => {
    const retry = () => void flush();
    const leaving = () => document.visibilityState === "hidden" && void flush();
    window.addEventListener("online", retry);
    window.addEventListener("pagehide", retry);
    document.addEventListener("visibilitychange", leaving);
    return () => {
      window.removeEventListener("online", retry);
      window.removeEventListener("pagehide", retry);
      document.removeEventListener("visibilitychange", leaving);
      // Leaving the screen sends what was typed in the last quiet seconds (a closed form loses nothing).
      void flush();
    };
  }, [flush]);

  // The save line's age, and a try again while offline.
  useEffect(() => {
    const timer = setInterval(() => {
      setTick((n) => n + 1);
      if (state === SAVE_STATE.OFFLINE && online()) void flush();
    }, TICK_MS);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, flush]);

  useEffect(() => () => clearTimeout(quiet.current), []);

  /** What the server now holds, after a rebase over a newer copy: measured against, not re-sent. */
  const rebased = useCallback((values: ProductFormInput, stockRecorded: boolean) => {
    taken.current = baseline(values, { stockTouched: stockRecorded, productType: latest.current.productType });
    refused.current.clear();
    publishRefused();
  }, []);

  /** The server filled these fields itself (a suggestion): measured against, never sent back (ai-listing-assist D15). */
  const adopt = useCallback((fields: Record<string, unknown>) => void Object.assign(taken.current, fields), []);

  /**
   * The server added to the draft itself (a video's frames, a shown video): the version the next save claims moves to it, and the
   * fields it changed are measured against, so the autosave neither conflicts nor drops them (video-input D7).
   */
  const adoptVersion = useCallback((version: number, fields: Record<string, unknown>): boolean => {
    if (version <= latest.current.versionRef.current) return false;
    latest.current.versionRef.current = version;
    Object.assign(taken.current, fields);
    return true;
  }, []);

  /** A refused field edited again is no longer refused. */
  const clearRefusal = useCallback((field: string) => {
    if (refused.current.delete(field)) {
      publishRefused();
      setState((current) => (refused.current.size === 0 && current === SAVE_STATE.REFUSED ? SAVE_STATE.IDLE : current));
    }
  }, []);

  /** Put on sale: everything typed goes first (R5), then the command, on the version that save returned. */
  const putOnSale = useCallback(async (salePrice: number | null, channels: readonly string[] = []): Promise<PutOnSaleResult> => {
    const o = latest.current;
    if (!id.current) throw new ApiError(DRAFT_MESSAGE.NOTHING_TO_SAVE, 400);
    const seconds = o.takeSeconds(SECONDS_CAP);
    try {
      return await o.api.putOnSale(id.current, {
        seenVersion: o.versionRef.current,
        ...(salePrice !== null && salePrice > 0 ? { salePrice } : {}),
        ...(channels.length > 0 ? { channels } : {}),
        ...(o.getReason?.() ? { reason: o.getReason?.() } : {}),
      });
    } catch (error) {
      o.giveSeconds(seconds);
      throw error;
    }
  }, []);

  /** A new product after one was put on sale: nothing held over, every field measured against the blank form. */
  const restart = useCallback((opened: ProductFormInput) => {
    id.current = null;
    gone.current = false;
    dirty.current = false;
    refused.current.clear();
    publishRefused();
    stepWas.current = "photos";
    taken.current = baseline(opened, { stockTouched: false, productType: null });
    setSavedAt(null);
    setState(SAVE_STATE.IDLE);
  }, []);

  return {
    state,
    savedAt,
    refusedFields,
    touched,
    flush,
    rebased,
    adopt,
    adoptVersion,
    clearRefusal,
    putOnSale,
    restart,
    store,
    /** Where this draft's queue is kept: its id, or the waiting key before there is one. */
    queueKey: key,
    refusedNow: () => [...refused.current.keys()],
    /** The gallery refs the last save took, which is what the server held before it added anything of its own. */
    takenMediaRefs: () => ((taken.current.media as Array<{ ref: string }> | undefined) ?? []).map((item) => item.ref),
    /** The fields typed that no save has taken. */
    unsaved: () => {
      const o = latest.current;
      return Object.keys(changedFields(o.form.getValues(), taken.current, refused.current, { stockTouched: o.stockTouched(), productType: o.productType }));
    },
    id: () => id.current,
  };
}
