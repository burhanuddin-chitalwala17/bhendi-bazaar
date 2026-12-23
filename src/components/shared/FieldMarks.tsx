"use client";

import { createContext, useContext } from "react";

/** Which fields carry a mark under them, and the words of the mark (a conflict's "Your change", listing-drafts ux.md S2). */
export interface FieldMarks {
  fields: ReadonlySet<string>;
  label: string;
}

const NONE: FieldMarks = { fields: new Set(), label: "" };

export const FieldMarksContext = createContext<FieldMarks>(NONE);

/** The mark for a registered field name ("stockLocations.0.quantity" is marked as "stockLocations"), or null. */
export function useFieldMark(name: string | undefined): string | null {
  const marks = useContext(FieldMarksContext);
  return name && marks.fields.has(name.split(".")[0]) ? marks.label : null;
}
