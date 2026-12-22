"use client";

import { useCallback, useState } from "react";
import { isUnusualPrice } from "@server/listing/bulk/price-sense";
import { rupeesToPaise } from "@/lib/format";
import { rupeesOf } from "@/components/listing/chat/chat-numbers";
import type { HeardNumber } from "@server/content/voice/voice.types";
import { HEARD, rowsFromHeard, valueFor, type HeardKind, type HeardRow, type HeardRows } from "./heard-numbers";

/** A pickup location the stock can be put at, and where its row sits among the form's stock rows. */
export interface HeardPlace {
  id: string;
  name: string;
  index: number;
}

/** What the form lets a confirmed number do: write into its own field, which the form's save then carries (programme Q18). */
export interface HeardFill {
  price: (rupees: number) => void;
  stock: (index: number, pieces: number) => void;
  weightKg: (kilograms: number) => void;
  /** The pack count, for a price said for a set on a type that has "Pack of". */
  pack: (count: number) => void;
}

interface Args {
  fill: HeardFill;
  /** The shop's active pickup locations. */
  places: readonly HeardPlace[];
  /** The type asks "Pack of", so "₹500 for 3" may be saved as a set. */
  packOf: boolean;
}

/** Why a Yes did not fill yet: the shop has a choice to make first. */
export const HOLD = { SET: "set", PLACE: "place" } as const;
export type Hold = (typeof HOLD)[keyof typeof HOLD];

/**
 * The rows under the notes box for what a note's words held (voice-input V4, D6, Q9, Q18). Only the shop's Yes fills a field,
 * and what was heard stays until it is answered, whatever is edited in the box. One job: these rows' state.
 */
export function useHeardNumbers({ fill, places, packOf }: Args) {
  const [heard, setHeard] = useState<HeardRows | null>(null);
  const [as, setAs] = useState<"set" | "each" | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  /** The unusual price asked to be typed again, and what was typed. */
  const [unusual, setUnusual] = useState<{ figure: number; typed: string; pack: number | null } | null>(null);
  const [hold, setHold] = useState<Hold | null>(null);

  const take = useCallback((numbers: HeardNumber[]) => {
    const found = rowsFromHeard(numbers);
    // With no active pickup location a stock figure has nowhere to go: it is left to the shop to type.
    if (places.length === 0) found.rows = found.rows.filter((r) => r.kind !== HEARD.STOCK);
    setHeard(found.rows.length > 0 || found.twoPrices ? found : null);
    setAs(null);
    setUnusual(null);
    setHold(null);
  }, [places.length]);

  const place = places.length === 1 ? places[0] : (places.find((p) => p.id === placeId) ?? null);

  /** The row is answered: it goes, and the card is gone once nothing is left. */
  const settle = useCallback((kind: HeardKind) => {
    setHold(null);
    if (kind === HEARD.PRICE) {
      setAs(null);
      setUnusual(null);
    }
    setHeard((now) => {
      if (!now) return now;
      const rows = now.rows.filter((r) => r.kind !== kind);
      return rows.length === 0 && (kind === HEARD.PRICE || !now.twoPrices) ? null : { ...now, rows };
    });
  }, []);

  const yes = useCallback(
    (row: HeardRow) => {
      if (row.kind === HEARD.PRICE) {
        const asked = row.count !== null && packOf;
        if (asked && as === null) return setHold(HOLD.SET);
        if (isUnusualPrice(rupeesToPaise(row.figure), null)) return setUnusual({ figure: row.figure, typed: "", pack: asked && as === "set" ? row.count : null });
        fill.price(row.figure);
        if (asked && as === "set" && row.count !== null) fill.pack(row.count);
      } else if (row.kind === HEARD.STOCK) {
        if (!place) return setHold(HOLD.PLACE);
        fill.stock(place.index, valueFor(row));
      } else fill.weightKg(valueFor(row));
      settle(row.kind);
    },
    [packOf, as, place, fill, settle],
  );

  /** The unusual price typed again: the same figure is "yes, really"; another is judged the same way. */
  const confirmTyped = useCallback(() => {
    if (!unusual) return;
    const rupees = rupeesOf(unusual.typed);
    if (rupees === null) return;
    if (rupees !== unusual.figure && isUnusualPrice(rupeesToPaise(rupees), null)) return setUnusual({ ...unusual, typed: "" });
    fill.price(rupees);
    if (unusual.pack !== null) fill.pack(unusual.pack);
    settle(HEARD.PRICE);
  }, [unusual, fill, settle]);

  return {
    heard,
    take,
    as,
    chooseSet: setAs,
    place,
    places,
    choosePlace: setPlaceId,
    unusual,
    typeUnusual: (typed: string) => setUnusual((now) => (now ? { ...now, typed } : now)),
    confirmTyped,
    hold,
    yes,
    /** Type it / Change: the row goes and its field is the shop's to fill. */
    leave: settle,
    /** The two-prices line is read: it goes. */
    dismiss: () => setHeard((now) => (now && now.rows.length > 0 ? { ...now, twoPrices: null } : null)),
    packOf,
  };
}
export type HeardNumbersState = ReturnType<typeof useHeardNumbers>;
