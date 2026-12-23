"use client";

import { useState } from "react";
import type { SaleItem } from "@server/catalog/product-draft.types";
import type { SellPlacesDTO } from "@server/channels/sell-places.types";
import { firstAsking, joinFacts } from "@/components/channel/sell-places-view";

/**
 * P1's rule (sale-preview D8, Q6): the card stands while the draft holds the minimum and has not been put on sale. It is
 * computed from what the screen holds, never stored, so it shows the first time it becomes true and again on every opening.
 * `missing` is null while the screen does not know (nothing read yet).
 */
export function readyCardShows(missing: readonly SaleItem[] | null, onSale: boolean): boolean {
  return !onSale && missing !== null && missing.length === 0;
}

/** The card's state: whether it shows, and the marketplace hint ("Optional: Amazon also asks for …") until "Later". */
export function useReadyCard(args: { missing: readonly SaleItem[] | null; onSale: boolean; places: SellPlacesDTO | null }) {
  const [later, setLater] = useState(false);
  const asking = firstAsking(args.places);
  return {
    show: readyCardShows(args.missing, args.onSale),
    asking: asking && !later ? { marketplace: asking.label, facts: joinFacts(asking.needs) } : null,
    later: () => setLater(true),
  };
}
