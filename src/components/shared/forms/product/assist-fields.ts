import type { SuggestionField, SuggestionFill } from "@server/catalog/suggestion-marks.types";
import { SUGGESTION_FIELDS } from "@server/catalog/suggestion-marks.types";

/** The four fields a suggestion may fill, as the form holds them. */
export interface SuggestableValues {
  name?: string;
  description?: string;
  keyFeatures?: string[];
  categoryId?: string;
}

export const isSuggestionField = (name: string): name is SuggestionField => (SUGGESTION_FIELDS as readonly string[]).includes(name);

export const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Empty as the server reads it for a draft: blank text, no category, no key feature with words in it (D15). */
export function isEmptyField(field: SuggestionField, values: SuggestableValues): boolean {
  switch (field) {
    case "keyFeatures":
      return (values.keyFeatures ?? []).every((feature) => !feature?.trim());
    case "categoryId":
      return !values.categoryId;
    default:
      return !(values[field] ?? "").trim();
  }
}

export interface ApplyPlan {
  /** Everything the server wrote, touched or not: what the autosave now measures against, so the org's own value over it is still sent. */
  held: SuggestionFill;
  /** The server wrote these on a draft: the form takes them clean, measured against and never sent back. */
  adopt: SuggestionFill;
  /** Empty and untouched, but the server wrote nothing (a product on sale): filled in the form only, sent by Save with its mark. */
  local: SuggestionFill;
  /** Filled before the ask or touched during it: "Suggested: …", Use this, Keep mine (Q8, Q31). */
  offer: SuggestionFill;
}

/**
 * What a reply does to the form (ai-listing-assist ux.md W3). A field touched since the ask is the org's even if it
 * is still empty (a keystroke and a cleared box both count, Q31); one that already holds the suggestion needs no offer.
 */
export function planApply(
  result: { offers: SuggestionFill; applied: readonly SuggestionField[]; onSale: boolean },
  values: SuggestableValues,
  touched: ReadonlySet<string>,
  formOnSale: boolean,
): ApplyPlan {
  const plan: { held: Record<string, unknown>; adopt: Record<string, unknown>; local: Record<string, unknown>; offer: Record<string, unknown> } = { held: {}, adopt: {}, local: {}, offer: {} };
  const serverFilled = new Set<string>(result.onSale ? [] : result.applied);
  for (const field of SUGGESTION_FIELDS) {
    const suggested = result.offers[field];
    if (suggested === undefined) continue;
    const mine = touched.has(field);
    if (serverFilled.has(field)) plan.held[field] = suggested;
    if (!mine && serverFilled.has(field)) plan.adopt[field] = suggested;
    // A product put on sale during the wait (Q30) is offered, never filled: only Save reaches buyers, and this form is a draft's.
    else if (!mine && formOnSale && isEmptyField(field, values)) plan.local[field] = suggested;
    else if (!sameValue(values[field], suggested)) plan.offer[field] = suggested;
  }
  return plan as ApplyPlan;
}

/** The value a product row holds for a suggestable field, as the form's own value reads it. */
export function valueOfProduct(product: { name: string; description: string; keyFeatures?: string[]; category: { id: string } }, field: SuggestionField): unknown {
  switch (field) {
    case "keyFeatures":
      return product.keyFeatures ?? [];
    case "categoryId":
      return product.category.id;
    default:
      return product[field];
  }
}

/** Frames to wait for a step or a collapsed group to show before giving up on a field. */
export const FOCUS_ATTEMPTS = 12;

const findAssistField = (field: string) =>
  document.querySelector<HTMLElement>(`[data-assist-field="${field}"]`) ??
  document.querySelector<HTMLElement>(`[name="${field}"]`) ??
  document.querySelector<HTMLElement>(`[name^="${field}."]`) ??
  document.getElementById(field);

/**
 * Takes the person to a field: once its step shows, focus the control that carries `data-assist-field`. A field under a
 * group that is still hidden (a step opening, "More options") is waited for a few frames rather than focused while hidden.
 */
export function focusAssistField(field: string): void {
  if (typeof window === "undefined") return;
  const attempt = (left: number) =>
    requestAnimationFrame(() => {
      const target = findAssistField(field);
      if (target?.closest("[hidden]") && left > 0) return void attempt(left - 1);
      if (!target && left > 0) return void attempt(left - 1);
      target?.scrollIntoView?.({ block: "center" });
      target?.focus();
    });
  attempt(FOCUS_ATTEMPTS);
}
