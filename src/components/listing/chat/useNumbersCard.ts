"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { CHAT_SET_KIND, type ChatReadResult } from "@server/listing/chat/chat.types";
import { boxesAreValid, boxesFromRead, NO_BOXES, numbersToSend, setOf, type NumberBoxes, type SaidSet } from "./chat-numbers";
import type { ChatLocation } from "./chat-categories";
import { SENT, type ChatSets } from "./useChatSets";

/** The numbers a card holds, in the order it shows them (ux.md C5). */
export const NUMBER_KIND = { PRICE: "price", MRP: "mrp", STOCK: "stock", WEIGHT: "weight" } as const;
export type NumberKind = (typeof NUMBER_KIND)[keyof typeof NUMBER_KIND];
export const NUMBER_KINDS: readonly NumberKind[] = [NUMBER_KIND.PRICE, NUMBER_KIND.MRP, NUMBER_KIND.STOCK, NUMBER_KIND.WEIGHT];

/** After this many reads that found no number the card asks for the price as digits and shows its boxes (C5 Terminal error). */
export const READS_BEFORE_BOXES = 2;

interface Args {
  sets: ChatSets;
  locations: readonly ChatLocation[];
  /** What each location holds now, for the count the shop saw (Invariant 6). */
  held: ReadonlyArray<{ orgAddressId: string; quantity: number }>;
  /** The type asks "Pack of", so "₹500 for 3" may be saved as a set (D7). */
  packOf: boolean;
  /** Typed answers cannot be read (paused, off, or the team is asking): boxes at once, no reading (C5 Refused). */
  boxesOnly: boolean;
}

interface Unusual {
  field: "price" | "mrp";
  category: string | null;
  /** The figure the server refused, which typing it again confirms. */
  figure: string;
  retyped: boolean;
}

/**
 * The numbers card (listing-chat C5, D7): what the shop typed is read into boxes, shown back, and only All correct sends it as one
 * set. Nothing is filled in for the shop (programme Q18): a number not said stays an empty box. One job: this card's state.
 */
export function useNumbersCard({ sets, locations, held, packOf, boxesOnly }: Args) {
  // Boxes from the start: the shop is shown what to fill, not asked to open it (auto-listing ux.md step 5).
  const [checking, setChecking] = useState(true);
  /** A message was read into this card, so it shows even when the minimum no longer asks for numbers (changing a price). */
  const [engaged, setEngaged] = useState(false);
  const [boxes, setBoxes] = useState<NumberBoxes>(NO_BOXES);
  /** The figures a read found: shown back as rows to check. A figure the shop types is theirs and stays a box. */
  const [readKinds, setReadKinds] = useState<readonly NumberKind[]>([]);
  const [confirmed, setConfirmed] = useState<readonly NumberKind[]>([]);
  const [said, setSaid] = useState<SaidSet | null>(null);
  const [askId, setAskId] = useState<string | null>(null);
  const [locationId, setLocationId] = useState<string | null>(null);
  const [added, setAdded] = useState<ChatLocation[]>([]);
  const [misses, setMisses] = useState(0);
  const [unusual, setUnusual] = useState<Unusual | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const attempt = useRef<{ signature: string; setId: string } | null>(null);

  const places = useMemo(() => [...locations, ...added].filter((l) => l.isActive), [locations, added]);
  const where = places.length === 1 ? places[0] : (places.find((l) => l.id === locationId) ?? null);
  const seen = where ? (held.find((row) => row.orgAddressId === where.id)?.quantity ?? null) : null;

  /** A read that found numbers fills the boxes it found; one that found none counts toward the plain ask for digits. */
  const adopt = useCallback((result: Pick<ChatReadResult, "numbers" | "perSet" | "askId">): boolean => {
    const found = result.numbers ?? [];
    if (found.length === 0) {
      setMisses((n) => n + 1);
      return false;
    }
    setBoxes((now) => boxesFromRead(found, now));
    setReadKinds(NUMBER_KINDS.filter((k) => found.some((n) => n.kind === k)));
    setAskId(result.askId);
    setSaid(setOf(result));
    setConfirmed([]);
    setMisses(0);
    setChecking(true);
    setEngaged(true);
    return true;
  }, []);

  const type = useCallback((kind: NumberKind, text: string) => {
    setBoxes((now) => ({ ...now, [kind]: text }));
    setReadKinds((now) => now.filter((k) => k !== kind));
    setConfirmed((now) => now.filter((k) => k !== kind));
    setHint(false);
    // A set was said for the figure read; a price typed over it is its own, and the read no longer vouches for it.
    if (kind === NUMBER_KIND.PRICE) {
      setSaid(null);
      setAskId(null);
    }
    setUnusual((now) => (now && now.field === kind ? { ...now, retyped: true } : now));
  }, []);

  const confirm = useCallback((kind: NumberKind) => setConfirmed((now) => (now.includes(kind) ? now : [...now, kind])), []);
  /** Change: the row becomes a box holding the figure, now the shop's own. */
  const change = useCallback((kind: NumberKind) => {
    setReadKinds((now) => now.filter((k) => k !== kind));
    setConfirmed((now) => now.filter((k) => k !== kind));
  }, []);

  const confirmUnusual = !!unusual && unusual.retyped && boxes[unusual.field].trim() === unusual.figure;
  const toSend = useMemo(
    () => numbersToSend({ boxes, location: where ? { id: where.id, seen } : null, said, askId, confirmUnusual }),
    [boxes, where, seen, said, askId, confirmUnusual],
  );
  // "₹500 for the set of 3, or each?" is the shop's to answer before anything is sent (D7).
  const setPending = !!said && packOf && said.as === null;
  const stockNeedsPlace = boxes.stock.trim() !== "" && !where;
  // Typing a different figure answers the refusal: the server judges the new one. Only the same figure typed again is "yes, really".
  const stillUnusual = !!unusual && !unusual.retyped;
  const unconfirmed = readKinds.some((k) => !confirmed.includes(k));
  const sendable = !!toSend && boxesAreValid(boxes) && !setPending && !stockNeedsPlace && !stillUnusual && !unconfirmed;

  const reset = useCallback(() => {
    setBoxes(NO_BOXES);
    setReadKinds([]);
    setConfirmed([]);
    setSaid(null);
    setAskId(null);
    setMisses(0);
    setUnusual(null);
    setChecking(true);
    setEngaged(false);
    attempt.current = null;
  }, [boxesOnly]);

  const send = useCallback(async () => {
    if (busy) return;
    if (!sendable || !toSend) return setHint(true);
    // One id per distinct set, kept while it is retried, so a lost reply is replayed and never saved twice.
    const signature = JSON.stringify(toSend);
    if (attempt.current?.signature !== signature) attempt.current = { signature, setId: crypto.randomUUID() };
    setBusy(true);
    setProblem(null);
    try {
      const outcome = await sets.send({ setId: attempt.current.setId, setKind: CHAT_SET_KIND.NUMBERS, numbers: toSend });
      if (outcome.kind === SENT.UNUSUAL) {
        // The figure becomes a box to type again; typing the same figure is the shop saying "yes, really".
        setUnusual({ field: outcome.field, category: outcome.category, figure: boxes[outcome.field].trim(), retyped: false });
        change(outcome.field);
        return;
      }
      if (outcome.kind === SENT.REFUSED) return setProblem(outcome.message);
      if (outcome.kind === SENT.FAILED) return setProblem("");
      // Saved, or in the line to go when the connection is back: the card is done either way.
      reset();
    } finally {
      setBusy(false);
    }
  }, [busy, sendable, toSend, boxes, sets, reset, change]);

  return {
    checking, engaged, toBoxes: () => { setChecking(true); setEngaged(true); }, startOver: reset,
    boxes, type, readKinds, confirmed, confirm, change,
    said, chooseSet: (as: "set" | "each") => setSaid((now) => (now ? { ...now, as } : now)), setPending, packOf,
    places, where, chooseLocation: setLocationId, addLocation: (l: ChatLocation) => { setAdded((now) => [...now, l]); setLocationId(l.id); }, stockNeedsPlace,
    adopt, misses, plainDigits: misses >= READS_BEFORE_BOXES,
    unusual: stillUnusual ? unusual : null,
    busy, problem, hint, send, sendable,
  };
}
export type NumbersCardState = ReturnType<typeof useNumbersCard>;
