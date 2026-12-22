"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CardWork, ChatStore } from "@/lib/offline/draft-store";

const EMPTY: CardWork = { answers: {}, skipped: [], notSure: [], muted: [] };

/**
 * One card's picks, held on this phone until Save answers and kept if the shop leaves or closes the app (listing-chat D3, Q14).
 * Every change is written through before the screen is told, so nothing a tap chose is lost to a closed tab.
 */
export function useCardPicks(store: ChatStore, productKey: string | null, cardKey: string) {
  const [work, setWork] = useState<CardWork>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const held = useRef<CardWork>(EMPTY);

  useEffect(() => {
    let live = true;
    if (!productKey) {
      setLoaded(true);
      return;
    }
    void store.loadPicks(productKey, cardKey).then((found) => {
      if (!live) return;
      held.current = found;
      setWork(found);
      setLoaded(true);
    });
    return () => void (live = false);
  }, [store, productKey, cardKey]);

  const update = useCallback(
    (change: (current: CardWork) => CardWork) => {
      const next = change(held.current);
      held.current = next;
      setWork(next);
      if (productKey) void store.savePicks(productKey, cardKey, next);
    },
    [store, productKey, cardKey],
  );

  const withoutAsk = (asks: Record<string, string> | undefined, key: string) => {
    if (!asks) return undefined;
    const { [key]: _gone, ...rest } = asks;
    return Object.keys(rest).length > 0 ? rest : undefined;
  };
  const without = (list: string[], key: string) => list.filter((k) => k !== key);
  return {
    work,
    loaded,
    // Changed picks are a different set: a kept id would replay the old one (review).
    /** A tap names no read; a typed answer the shop said Yes to names the one it was read by. */
    pick: (key: string, value: string | number | boolean, askId?: string) =>
      update((w) => {
        const asks = askId ? { ...(w.asks ?? {}), [key]: askId } : withoutAsk(w.asks, key);
        return { ...w, setId: undefined, answers: { ...w.answers, [key]: value }, skipped: without(w.skipped, key), notSure: without(w.notSure, key), asks };
      }),
    unpick: (key: string) =>
      update((w) => {
        const { [key]: _gone, ...rest } = w.answers;
        return { ...w, setId: undefined, answers: rest, asks: withoutAsk(w.asks, key) };
      }),
    skip: (key: string) =>
      update((w) => {
        const { [key]: _gone, ...rest } = w.answers;
        return { ...w, setId: undefined, answers: rest, skipped: [...without(w.skipped, key), key], notSure: without(w.notSure, key) };
      }),
    notSure: (key: string) =>
      update((w) => {
        const { [key]: _gone, ...rest } = w.answers;
        return { ...w, setId: undefined, answers: rest, notSure: [...without(w.notSure, key), key], skipped: without(w.skipped, key) };
      }),
    /** The set's id is made once and kept until the set lands, so a lost reply is resent and replayed, never saved twice. */
    setId: (make: () => string): string => {
      if (held.current.setId) return held.current.setId;
      const id = make();
      update((w) => ({ ...w, setId: id }));
      return id;
    },
    seen: (keys: string[]) => update((w) => (JSON.stringify(w.seen ?? []) === JSON.stringify(keys) ? w : { ...w, seen: keys })),
    /** Saved: the picks are the product's now; "Not sure" is not asked again in this card, a skip comes round again. */
    saved: () => update((w) => ({ answers: {}, skipped: [], notSure: [], muted: [...new Set([...w.muted, ...w.notSure])], seen: w.seen })),
  };
}
export type CardPicks = ReturnType<typeof useCardPicks>;
