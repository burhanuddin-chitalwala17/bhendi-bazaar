"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SUGGESTION_FIELDS, type SuggestionField, type SuggestionMarks } from "@server/catalog/suggestion-marks.types";
import type { ProductForm } from "./ProductSections";
import { isSuggestionField, sameValue } from "./assist-fields";

/** A field that holds a suggestion: the `Writing` it came from and the value it was given. */
export interface Mark {
  id: string;
  value: unknown;
}
export type DeviceMarks = Partial<Record<SuggestionField, Mark>>;

/**
 * Which fields still hold a suggestion, and which were touched since the ask (ai-listing-assist D15, Q31). A mark holds
 * only while the field still equals what it was given, so typing in a marked field ends it with no bookkeeping of its
 * own, and the mark a save carries is read from the form at the moment it goes.
 */
export function useSuggestionMarks(form: Pick<ProductForm, "getValues" | "watch">, initial: DeviceMarks) {
  const [marks, setMarks] = useState<DeviceMarks>(initial);
  const held = useRef(marks);
  held.current = marks;
  const tracking = useRef(false);
  const applying = useRef(false);
  const touchedSince = useRef(new Set<SuggestionField>());
  /** "Use this" waits for the field to take the value (the category goes through its sheet) before it marks. */
  const expected = useRef<Partial<Record<SuggestionField, Mark>>>({});

  // Any change to one of the four fields while an ask is out is the seller's, even a cleared box (Q31).
  useEffect(() => {
    const subscription = form.watch((_values, { name }) => {
      const field = name?.split(".")[0];
      if (!field || !isSuggestionField(field)) return;
      if (tracking.current && !applying.current) touchedSince.current.add(field);
      const wanted = expected.current[field];
      if (!wanted) return;
      delete expected.current[field];
      if (sameValue((form.getValues() as unknown as Record<string, unknown>)[field], wanted.value)) setMarks((current) => ({ ...current, [field]: wanted }));
    });
    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the form's subscription is made once
  }, []);

  const mark = useCallback((field: SuggestionField, id: string, value: unknown) => setMarks((current) => ({ ...current, [field]: { id, value } })), []);
  const expect = useCallback((field: SuggestionField, id: string, value: unknown) => void (expected.current[field] = { id, value }), []);
  const clear = useCallback(() => setMarks({}), []);
  const begin = useCallback(() => {
    touchedSince.current = new Set();
    tracking.current = true;
  }, []);
  const end = useCallback(() => {
    tracking.current = false;
    touchedSince.current = new Set();
  }, []);
  /** Our own writes into the form are not the seller's touches. */
  const writing = useCallback((write: () => void) => {
    applying.current = true;
    try {
      write();
    } finally {
      applying.current = false;
    }
  }, []);

  /** The marks a save of these fields carries: only those still holding what they were given. */
  const forSave = useCallback(
    (fields: readonly string[]): SuggestionMarks => {
      const values = form.getValues() as unknown as Record<string, unknown>;
      const out: SuggestionMarks = {};
      for (const field of SUGGESTION_FIELDS) {
        const held$ = held.current[field];
        if (fields.includes(field) && held$ && sameValue(values[field], held$.value)) out[field] = held$.id;
      }
      return out;
    },
    [form],
  );

  return { marks, mark, expect, clear, begin, end, writing, forSave, touched: () => touchedSince.current, get: (field: SuggestionField) => held.current[field] };
}
export type SuggestionMarksHandle = ReturnType<typeof useSuggestionMarks>;
