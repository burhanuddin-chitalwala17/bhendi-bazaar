"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { OFFLINE_MESSAGE, TIMEOUT_UNSURE_MESSAGE } from "@/lib/api-client";
import { DRAFT_MESSAGE, type PutOnSaleChannelsDTO, type PutOnSaleReason, type PutOnSaleResult, type SaleItem } from "@server/catalog/product-draft.types";
import { editConflictOf, EDIT_CONFLICT } from "./edit-overview";
import { FLUSH, type FlushOutcome } from "./useDraftAutosave";
import { saleItemStep } from "./draft-payload";
import type { ProductStepKey } from "./product-steps";

/** The product just put on sale, with the marketplaces the sale carried and dropped (P6). */
export type SoldProduct = Extract<PutOnSaleResult, { status: "onSale" }>["product"] & { channels?: PutOnSaleChannelsDTO };

/** What a failed Put on sale says under the button (ux.md S4). */
export const SALE_FAILURE = { FAILED: "failed", STILL_WAITING: "still_waiting", ALREADY: "already" } as const;
export type SaleFailure = (typeof SALE_FAILURE)[keyof typeof SALE_FAILURE];

interface Options {
  /** Everything typed is saved first (R5); how that ended decides whether the command may go. */
  flush: () => Promise<FlushOutcome>;
  /** The id of the draft, or null while nothing has been typed. */
  draftId: () => string | null;
  /** What the form still lacks right now, for a draft that does not exist yet and for the offline wait. */
  missingLocally: () => SaleItem[];
  /** Runs the command on the version the last save returned, naming the marketplaces ticked (sale-preview P5). */
  command: (channels: string[]) => Promise<PutOnSaleResult>;
  online: boolean;
  /** Opens the step holding the first missing item behind the sheet (Q18). */
  goToStep: (step: ProductStepKey) => void;
  /** A refused field outside the minimum stops Put on sale and shows its reason (Q20). */
  showFirstRefusal: () => void;
  /** A team Put on sale needs the reason the shop will read; false stops it at that field. */
  readyToSend: () => boolean;
  /** The conflict flow of the autosave: the newest copy, the shop's changes put back (S4 Refused). */
  onConflict: (error: ApiError) => void;
  onGone: (message: string) => void;
  onSold: (product: SoldProduct) => void;
}

/**
 * Put on sale (listing-drafts ux.md S3, S4, Q16): always tappable; saves what was typed first; lists what is missing
 * in a sheet while the form opens the step behind it; waits for the connection with the screen open and is cancelled
 * by leaving. One request at a time: a second tap while one runs is ignored.
 */
export function usePutOnSale(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<SaleFailure | null>(null);
  const [sheet, setSheet] = useState<{ missing: SaleItem[]; reason?: PutOnSaleReason } | null>(null);
  const [waitingForConnection, setWaitingForConnection] = useState(false);
  const running = useRef(false);
  // What the last tap ticked: a retry that waited for the connection sends the same places.
  const channels = useRef<string[]>([]);

  const showMissing = useCallback((missing: SaleItem[], reason?: PutOnSaleReason) => {
    setSheet({ missing, reason });
    latest.current.goToStep(saleItemStep(missing[0]));
  }, []);

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailure(null);
    const o = latest.current;
    try {
      if (!o.readyToSend()) return;
      const typed = await o.flush();
      if (typed === FLUSH.STOPPED) return;
      if (typed === FLUSH.REFUSED) {
        o.showFirstRefusal();
        return;
      }
      if (typed === FLUSH.OFFLINE) {
        // Wait only when the browser says offline; a failing request on a "connected" device is a failure to retry by hand.
        if (o.online) setFailure(SALE_FAILURE.FAILED);
        else setWaitingForConnection(true);
        return;
      }
      if (!o.draftId()) {
        // Nothing was ever typed, so there is no draft to ask: every item of the minimum is missing (S3 Many items).
        showMissing(o.missingLocally());
        return;
      }
      const result = await o.command(channels.current);
      if (result.status === "missing") showMissing(result.missing, result.reason);
      else o.onSold({ ...result.product, channels: result.channels });
    } catch (error) {
      if (!(error instanceof ApiError)) setFailure(SALE_FAILURE.FAILED);
      else if (editConflictOf(error) === EDIT_CONFLICT.VERSION) o.onConflict(error);
      else if (error.message === OFFLINE_MESSAGE && !o.online) setWaitingForConnection(true);
      else if (error.message === TIMEOUT_UNSURE_MESSAGE) setFailure(SALE_FAILURE.STILL_WAITING);
      else if (error.message === DRAFT_MESSAGE.ALREADY_ON_SALE) setFailure(SALE_FAILURE.ALREADY);
      else if (error.message === DRAFT_MESSAGE.REMOVED) o.onGone(error.message);
      else setFailure(SALE_FAILURE.FAILED);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [showMissing]);

  // The connection is back: what waited goes (Q16). Leaving the screen unmounts this, which is the cancel.
  useEffect(() => {
    if (!waitingForConnection || !options.online) return;
    setWaitingForConnection(false);
    void run();
  }, [waitingForConnection, options.online, run]);

  /** `tap` with the places chosen; no argument sends Bhendi-Bazaar.Com only. */
  const tap = useCallback((chosen?: string[]) => {
    channels.current = chosen ?? [];
    return run();
  }, [run]);

  return {
    tap,
    busy,
    failure,
    sheet,
    closeSheet: () => setSheet(null),
    waitingForConnection,
    cancelWaiting: () => setWaitingForConnection(false),
  };
}
