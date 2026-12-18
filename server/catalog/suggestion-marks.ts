import { SUGGESTION_FIELDS, type SuggestionField, type SuggestionMarks } from "@server/catalog/suggestion-marks.types";

/** The stored map, read as the closed set: a key or a value of any other shape is dropped. */
export function asMarks(stored: unknown): SuggestionMarks {
  const marks: SuggestionMarks = {};
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return marks;
  for (const field of SUGGESTION_FIELDS) {
    const id = (stored as Record<string, unknown>)[field];
    if (typeof id === "string" && id !== "") marks[field] = id;
  }
  return marks;
}

/** The suggestion fields a draft write names. */
export const writtenSuggestionFields = (w: Partial<Record<SuggestionField, unknown>>): SuggestionField[] =>
  SUGGESTION_FIELDS.filter((field) => w[field] !== undefined);

/**
 * The map after a draft save: a field the save writes loses its mark unless the same save marks it ("Use this");
 * a mark given for a field the save does not write names nothing it holds, so it is dropped.
 */
export function nextMarks(held: SuggestionMarks, written: readonly SuggestionField[], given: SuggestionMarks = {}): SuggestionMarks {
  const next: SuggestionMarks = {};
  for (const field of SUGGESTION_FIELDS) {
    const mark = written.includes(field) ? given[field] : held[field];
    if (mark) next[field] = mark;
  }
  return next;
}
