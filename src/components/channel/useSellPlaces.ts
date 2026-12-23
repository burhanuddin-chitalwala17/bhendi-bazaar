"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SellPlacesDTO } from "@server/channels/sell-places.types";
import type { SellPlacesPreviewBody } from "@/lib/validation/schemas/sell-places.schema";
import { adminSellPlacesApiClient } from "./adminSellPlacesApiClient";
import { sellPlacesApiClient } from "./sellPlacesApiClient";

/** A re-read never goes more often than this (sale-preview D1 "at most once in 5 s"). */
export const SELL_PLACES_MIN_GAP_MS = 5_000;

interface Args {
  orgId: string;
  productId: string | null;
  team: boolean;
  /** False until the screen needs it (a card on screen, a sheet open). */
  enabled: boolean;
  /** Changes whenever the product was saved: the read is made again then. */
  version: unknown;
  /** The device's unsaved values, for a product on sale (Q12); absent reads what is saved. */
  values?: SellPlacesPreviewBody | null;
}

/**
 * "Where it will sell" (D1, D9): the read, made again when the product's version moves and never more than once in five
 * seconds. A failed read leaves the last answer standing and says it failed; one marketplace failing is its own row's `unread`.
 */
export function useSellPlaces({ orgId, productId, team, enabled, version, values = null }: Args) {
  const [places, setPlaces] = useState<SellPlacesDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastAt = useRef(0);
  const run = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const valuesKey = values ? JSON.stringify(values) : "";
  const latest = useRef({ orgId, productId, team, values });
  latest.current = { orgId, productId, team, values };

  const read = useCallback(async () => {
    const now = latest.current;
    if (!now.productId) return;
    const mine = ++run.current;
    lastAt.current = Date.now();
    setLoading(true);
    setFailed(false);
    try {
      const id = now.productId;
      const next = now.values
        ? now.team ? await adminSellPlacesApiClient.preview(id, now.values) : await sellPlacesApiClient.preview(now.orgId, id, now.values)
        : now.team ? await adminSellPlacesApiClient.places(id) : await sellPlacesApiClient.places(now.orgId, id);
      if (mine === run.current) setPlaces(next);
    } catch {
      if (mine === run.current) setFailed(true);
    } finally {
      if (mine === run.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled || !productId) return;
    const wait = Math.max(0, lastAt.current + SELL_PLACES_MIN_GAP_MS - Date.now());
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void read(), wait);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [enabled, productId, version, valuesKey, read]);

  /** "Try again": an explicit tap is not held back. */
  const retry = useCallback(() => void read(), [read]);
  return { places, loading, failed, retry };
}
export type SellPlaces = ReturnType<typeof useSellPlaces>;
