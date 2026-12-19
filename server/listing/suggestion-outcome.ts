import { SUGGESTION_FIELDS, type SuggestionField, type SuggestionMarks } from "@server/catalog/suggestion-marks.types";

/**
 * Kept, edited, cleared (ai-listing-assist D17; R16, A14). A field is judged against the reply of the `Writing` row it
 * was suggested from, never "the latest row", which may be a reply that was never applied.
 */

/** The field values a product holds when the outcome is read. `undefined` is a field the form did not send; `null` or empty, one cleared. */
export interface SuggestionCurrent {
  name?: string | null;
  description?: string | null;
  keyFeatures?: string[] | null;
  categoryId?: string | null;
}

export interface OutcomeCounts {
  kept: number;
  edited: number;
  cleared: number;
}

type Reply = Partial<Record<SuggestionField, string | string[] | undefined>>;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const points = (value: unknown) => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);

/** One field's verdict: `null` when there is nothing to judge it against. */
function judge(field: SuggestionField, replied: unknown, now: unknown): keyof OutcomeCounts {
  if (field === "keyFeatures") {
    const was = points(replied);
    const is = points(now);
    if (is.length === 0) return "cleared";
    return was.length === is.length && was.every((point, i) => point === is[i]) ? "kept" : "edited";
  }
  const is = text(now);
  if (is === "") return "cleared";
  return text(replied) === is ? "kept" : "edited";
}

export function outcomeCounts(suggested: SuggestionMarks, current: SuggestionCurrent, replies: ReadonlyMap<string, Reply>): OutcomeCounts {
  const counts: OutcomeCounts = { kept: 0, edited: 0, cleared: 0 };
  for (const field of SUGGESTION_FIELDS) {
    const writingId = suggested[field];
    const reply = writingId ? replies.get(writingId) : undefined;
    if (!reply || reply[field] === undefined || current[field] === undefined) continue;
    counts[judge(field, reply[field], current[field])] += 1;
  }
  return counts;
}

export interface AppliedAsk {
  writingId: string | null;
  appliedFields: readonly string[];
}

/**
 * The fields a product's suggestions filled and the reply each came from: a mark still held wins, else the latest ask
 * that applied the field. An edit clears a mark (U4), so the asks are what remember a field was suggested and then changed.
 */
export function suggestedWith(held: SuggestionMarks, asks: readonly AppliedAsk[]): SuggestionMarks {
  const suggested: SuggestionMarks = {};
  for (const ask of asks) {
    if (!ask.writingId) continue;
    for (const field of SUGGESTION_FIELDS) if (ask.appliedFields.includes(field)) suggested[field] = ask.writingId;
  }
  for (const field of SUGGESTION_FIELDS) if (held[field]) suggested[field] = held[field];
  return suggested;
}
