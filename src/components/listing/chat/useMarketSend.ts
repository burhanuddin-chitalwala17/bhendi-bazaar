"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isMarketplaceChannel, type MarketplaceChannel } from "@server/channels/channel-connection.types";
import { LISTING_STATUS } from "@server/channels/platform-listing.types";
import { HARD_REASONS, type ListingRefusalDTO, type SellPlacesDTO } from "@server/channels/sell-places.types";
import type { ListingQuestion } from "@server/listing/listing-questions.types";
import { adminSellPlacesApiClient } from "@/components/channel/adminSellPlacesApiClient";
import { sellPlacesApiClient } from "@/components/channel/sellPlacesApiClient";
import { askersOf } from "./chat-market";
import type { SendOutcome } from "./useChatSets";

/** What the marketplace card says after a save (C8 Success, Retryable error, Terminal error). */
export interface MarketSaved {
  /** The marketplaces whose questions were just saved. */
  names: string[];
  /** Set only when the set was sent to a marketplace. */
  sent: { channel: MarketplaceChannel; label: string; failed: boolean; started: boolean } | null;
}

interface Args {
  orgId: string;
  productId: string | null;
  team: boolean;
  onSale: boolean;
  /** "Where it will sell" for this product on sale: which marketplace a listing can be made for from here (Q7). */
  places: SellPlacesDTO | null;
  /** The read of the places failed and nothing was ever read: a save here cannot say where it goes. */
  placesFailed?: boolean;
}

/**
 * C8's send (sale-preview D6): which marketplace a card's set goes to once it saves, and what a marketplace's refusal says. The refusal
 * is read only after a send, never on opening the chat: a product with nothing sent has no listing there to read.
 */
export function useMarketSend({ orgId, productId, team, onSale, places, placesFailed = false }: Args) {
  const [refusal, setRefusal] = useState<ListingRefusalDTO | null>(null);
  const run = useRef(0);

  /** The first marketplace asking one of these questions that a listing can be made for from here; none for a draft, or while the places are unread. */
  const channelFor = useCallback(
    (walk: readonly ListingQuestion[]): string | undefined => {
      if (!onSale || !places) return undefined;
      const asking = new Set(walk.flatMap((q) => askersOf(q)));
      return places.marketplaces.find((m) => asking.has(m.channel) && !HARD_REASONS.includes(m.state))?.channel;
    },
    [onSale, places],
  );

  const refusalOf = useCallback(
    async (channel: MarketplaceChannel) => {
      if (!productId) return;
      const mine = ++run.current;
      try {
        const read = team ? await adminSellPlacesApiClient.refusal(productId, channel) : await sellPlacesApiClient.refusal(orgId, productId, channel);
        if (mine === run.current) setRefusal(read.refusal);
      } catch {
        if (mine === run.current) setRefusal(null);
      }
    },
    [orgId, productId, team],
  );

  /** After a send came back: a refusal is read once, only when the marketplace was started. */
  const afterSend = useCallback(
    (channel: string, labelOf: (c: MarketplaceChannel) => string, outcome: SendOutcome): MarketSaved["sent"] => {
      setRefusal(null);
      if (outcome.kind !== "saved" || !outcome.send || !isMarketplaceChannel(channel)) return null;
      const started = !!outcome.send.sent?.kept.includes(channel);
      if (started) void refusalOf(channel);
      return { channel, label: labelOf(channel), failed: !!outcome.send.sendFailed, started };
    },
    [refusalOf],
  );

  useEffect(() => {
    if (!onSale) setRefusal(null);
  }, [onSale]);

  // Arriving from "Fix it in chat" (or opening a product a marketplace turned down earlier): the refusal is read once the places say a
  // listing needs attention, so the card is there without a send first (sale-preview D6).
  const needing = onSale ? (places?.marketplaces.find((m) => m.status?.status === LISTING_STATUS.ATTENTION)?.channel ?? null) : null;
  useEffect(() => {
    if (needing) void refusalOf(needing);
  }, [needing, refusalOf]);

  /** The places could not be read, so a save here cannot say where it goes: the card says so rather than saving quietly (C8). */
  const unread = onSale && !places && placesFailed;

  return { channelFor, afterSend, refusal, unread, clear: () => setRefusal(null) };
}
