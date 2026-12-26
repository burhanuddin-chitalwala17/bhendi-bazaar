"use client";

import { useCallback, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { SALE_STATUS, type SelectionSaleResult } from "@server/listing/bulk/batch.types";
import type { MarketplaceChannel } from "@server/channels/channel-connection.types";
import type { BulkPlacesDTO } from "@server/channels/sell-places.types";
import { batchApiClient } from "./batchApiClient";
import { BULK_COPY } from "./bulk-copy";
import type { ActiveClock } from "./active-clock";
import type { AdoptedVersions } from "./useAdoptedVersions";

export const SALE_PHASE = { IDLE: "idle", BUSY: "busy", FAILED: "failed", DONE: "done" } as const;
export type SalePhase = (typeof SALE_PHASE)[keyof typeof SALE_PHASE];

interface Options {
  orgId: string;
  batchId: string;
  refresh: () => Promise<unknown>;
  clock: ActiveClock;
  versions: AdoptedVersions;
}

/**
 * Putting a ticked selection on sale (bulk-photo-drop D9, B7). One call; each product is its own sale on the server, so a result
 * can be part on sale, part short of the minimum and part failed on its own. Nothing is sent for a product the sheet counts as
 * still needing something: those stay in the queue.
 */
export function useSelectionSale({ orgId, batchId, refresh, clock, versions }: Options) {
  const [phase, setPhase] = useState<SalePhase>(SALE_PHASE.IDLE);
  const [result, setResult] = useState<SelectionSaleResult | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [places, setPlaces] = useState<BulkPlacesDTO | null>(null);
  /** The marketplaces the last Put on sale carried, so "Try again for these" carries the same ones. */
  const [sent, setSent] = useState<MarketplaceChannel[]>([]);

  /** B7's counts per marketplace, read as the sheet opens (D5, B7 Stale). A failed read leaves Bhendi-Bazaar.Com alone: nothing is sent to a marketplace unseen. */
  const readRun = useRef(0);
  const readPlaces = useCallback(async (productIds: readonly string[]) => {
    const mine = ++readRun.current;
    setPlaces(null);
    if (productIds.length === 0) return;
    try {
      const read = await batchApiClient.salePreview(orgId, batchId, [...productIds]);
      if (mine === readRun.current) setPlaces(read);
    } catch {
      if (mine === readRun.current) setPlaces(null);
    }
  }, [batchId, orgId]);

  const run = useCallback(async (items: ReadonlyArray<{ productId: string; version: number }>, channels: MarketplaceChannel[] = []) => {
    const taken = clock.take();
    setPhase(SALE_PHASE.BUSY);
    setFailure(null);
    try {
      const reply = await batchApiClient.putOnSale(orgId, batchId, items.map((i) => ({ productId: i.productId, seenVersion: versions.seen(i.productId, i.version) })), taken, channels);
      setSent(channels);
      versions.adopt(reply.products);
      setResult((before) => (before && reply.products.length < before.products.length ? merge(before, reply) : reply));
      setPhase(SALE_PHASE.DONE);
      await refresh();
    } catch (error) {
      clock.give(taken);
      setFailure(error instanceof ApiError && error.mayHaveLanded ? BULK_COPY.sale.unsure : BULK_COPY.sale.failed);
      setPhase(SALE_PHASE.FAILED);
    }
  }, [batchId, clock, orgId, refresh, versions]);

  const reset = useCallback(() => {
    setPhase(SALE_PHASE.IDLE);
    setResult(null);
    setFailure(null);
    setPlaces(null);
  }, []);

  return { phase, result, failure, run, reset, places, sent, readPlaces };
}

/** A retry for some products replaces their outcomes in the first result, so the counts still cover the whole selection. */
function merge(before: SelectionSaleResult, retry: SelectionSaleResult): SelectionSaleResult {
  const again = new Map(retry.products.map((p) => [p.productId, p]));
  const products = before.products.map((p) => again.get(p.productId) ?? p);
  const count = (status: string) => products.filter((p) => p.status === status).length;
  return { ...retry, products, onSale: count(SALE_STATUS.ON_SALE), missing: count(SALE_STATUS.MISSING), failed: count(SALE_STATUS.FAILED) };
}

export type SelectionSale = ReturnType<typeof useSelectionSale>;
