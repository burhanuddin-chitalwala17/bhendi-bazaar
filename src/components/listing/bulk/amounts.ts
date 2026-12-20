import { VALUE_FIELD } from "@server/listing/bulk/batch.types";
import type { CardField } from "./useSelectionValues";

/** What a typed amount comes to for a field, or null when it cannot be read (B6 Terminal error). Rupees to two places, a whole stock, grams. */
export function readAmount(field: CardField, text: string): { amount: number; shown: string } | null {
  const raw = text.trim().replace(/^₹\s*/, "").replace(/,/g, "");
  if (raw === "" || !/^\d+(\.\d+)?$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  if (field === VALUE_FIELD.PRICE) return /^\d+(\.\d{1,2})?$/.test(raw) && value > 0 ? { amount: value, shown: raw } : null;
  if (field === VALUE_FIELD.STOCK) return Number.isInteger(value) ? { amount: value, shown: raw } : null;
  // Weight is typed in grams and kept in kilograms (D8).
  return value > 0 && value <= 1_000_000 ? { amount: value / 1000, shown: raw } : null;
}

/** The family of products a "same price" defaults to: the biggest family among them, else every product (B6 First use). */
export function defaultTicked<T extends { productId: string; familyKey: string | null }>(products: readonly T[]): string[] {
  const families = new Map<string, string[]>();
  for (const p of products) if (p.familyKey) families.set(p.familyKey, [...(families.get(p.familyKey) ?? []), p.productId]);
  const best = [...families.values()].sort((a, b) => b.length - a.length)[0];
  return best && best.length >= 2 ? best : products.map((p) => p.productId);
}
