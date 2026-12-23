"use client";

import { useCallback, useRef, useState } from "react";
import type { MarketplaceChannel } from "@server/channels/channel-connection.types";
import type { SellPlacesDTO } from "@server/channels/sell-places.types";
import { tickedOf, whereOf } from "./sell-places-view";

/**
 * The ticks of "Where it will sell" (P3, P5): every marketplace that is ready starts ticked, and the shop's own unticking
 * is kept until it ticks again. Only a ready marketplace can be ticked; what the button names is exactly what is sent (Q10).
 */
export function useTickedChannels(places: SellPlacesDTO | null) {
  const [unticked, setUnticked] = useState<ReadonlySet<MarketplaceChannel>>(new Set());
  const ticked = tickedOf(places, unticked);
  const now = useRef(ticked);
  now.current = ticked;

  const toggle = useCallback((channel: MarketplaceChannel) => {
    setUnticked((then) => {
      const next = new Set(then);
      if (next.has(channel)) next.delete(channel);
      else next.add(channel);
      return next;
    });
  }, []);

  return { ticked, toggle, where: whereOf(places, ticked), /** Read at tap time, so a tap never sends an older tick. */ tickedNow: () => now.current };
}
export type TickedChannels = ReturnType<typeof useTickedChannels>;
