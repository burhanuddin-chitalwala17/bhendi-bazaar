import { isOwnOrigin, KEPT_ORIGINS, type Origin } from "../listing-facts";
import type { ProductChange, ProductChangeBasis } from "@server/catalog/product-change.types";
import { pricingForForm } from "@server/catalog/product-pricing.types";
import { paiseToRupees } from "@server/shared/money";
import type { ChatUndoPrevious, ChatUndoStockRow } from "./chat.types";

type Held = { value: string | number | boolean; origin: string } | null;

const ownEntry = (stored: Record<string, unknown>, key: string): Held => {
  const entry = stored[key] as { value?: unknown; origin?: unknown } | undefined;
  const v = entry?.value;
  return entry && isOwnOrigin(entry.origin) && (typeof v === "string" || typeof v === "number" || typeof v === "boolean") ? { value: v, origin: String(entry.origin) } : null;
};

/** What a change replaces, taken before it is saved: the product's own answers, fields, money, weight and stock rows it touches (D1, H5). */
export function previousOf(basis: ProductChangeBasis, change: ProductChange, setKind: ChatUndoPrevious["setKind"], keys: string[]): { previous: ChatUndoPrevious; stock: ChatUndoStockRow[] | null } {
  const facts: ChatUndoPrevious["facts"] = {};
  for (const key of Object.keys(change.facts ?? {})) facts[key] = ownEntry(basis.facts, key);
  const measurements: ChatUndoPrevious["measurements"] = {};
  for (const key of Object.keys(change.measurements ?? {})) measurements[key] = ownEntry(basis.measurements, key);

  const fields: ChatUndoPrevious["fields"] = {};
  const named = change.fields ?? {};
  if (named.name !== undefined) fields.name = basis.name;
  if (named.description !== undefined) fields.description = basis.description;
  if (named.keyFeatures !== undefined) fields.keyFeatures = basis.keyFeatures;
  if (named.categoryId !== undefined) fields.categoryId = basis.categoryId;

  let money: ChatUndoPrevious["money"];
  if (change.price !== undefined || change.mrp !== undefined) {
    if (basis.onSale) {
      // The form's two figures: what buyers pay and the printed maximum, as the form shows them.
      const shown = pricingForForm({ price: basis.price as number, mrpPaise: basis.mrpPaise, markdownPaise: basis.markdownPaise });
      money = { price: shown.sale ?? shown.mrp, mrpPaise: shown.mrp };
    } else {
      money = { ...(change.price !== undefined ? { price: basis.price } : {}), ...(change.mrp !== undefined ? { mrpPaise: basis.mrpPaise } : {}) };
    }
  }

  const rows = change.stock?.flatMap((row) => (row.quantity === null ? [] : [{ orgAddressId: row.orgAddressId, previous: basis.stock.find((s) => s.orgAddressId === row.orgAddressId)?.quantity ?? null, saved: row.quantity }]));
  return {
    previous: {
      onSale: basis.onSale, setKind, facts, measurements, fields, keys,
      ...(money ? { money } : {}),
      ...(change.weightKg !== undefined ? { weight: basis.weight } : {}),
    },
    stock: rows && rows.length > 0 ? rows : null,
  };
}

/**
 * The change that puts a set back (D3): each answer to what the product itself held, or taken back when it held none, with the
 * origin an assistant's or a copied answer had; money and weight to what they were; each stock row compared against what the
 * set saved. The caller sends it on the version the set returned.
 */
export function undoChange(previous: ChatUndoPrevious, stock: ChatUndoStockRow[] | null, seenVersion: number): ProductChange {
  const origins: Partial<Record<string, Origin>> = {};
  const answers = (held: Record<string, Held>) =>
    Object.fromEntries(Object.entries(held).map(([key, was]) => {
      if (was && (KEPT_ORIGINS as readonly string[]).includes(was.origin)) origins[key] = was.origin as Origin;
      return [key, was ? was.value : null];
    }));
  const facts = answers(previous.facts);
  const measurements = answers(previous.measurements) as Record<string, number | null>;
  const f = previous.fields;
  const change: ProductChange = {
    seenVersion,
    ...(Object.keys(facts).length > 0 ? { facts } : {}),
    ...(Object.keys(measurements).length > 0 ? { measurements } : {}),
    ...(Object.keys(origins).length > 0 ? { answerOrigins: origins } : {}),
  };
  const fields: NonNullable<ProductChange["fields"]> = {};
  if (f.name !== undefined) fields.name = f.name ?? "";
  if (f.description !== undefined) fields.description = f.description ?? "";
  if (f.keyFeatures !== undefined) fields.keyFeatures = f.keyFeatures;
  if (f.categoryId !== undefined) fields.categoryId = f.categoryId;
  if (Object.keys(fields).length > 0) change.fields = fields;
  if (previous.money) {
    if (previous.money.price !== undefined) change.price = previous.money.price === null ? null : paiseToRupees(previous.money.price);
    if (previous.money.mrpPaise !== undefined) change.mrp = previous.money.mrpPaise === null ? null : paiseToRupees(previous.money.mrpPaise);
  }
  if (previous.weight !== undefined) change.weightKg = previous.weight;
  if (stock) {
    // A row a product on sale saved at zero is gone, so there is nothing to compare it against.
    change.stock = stock.map((row) => ({ orgAddressId: row.orgAddressId, quantity: row.previous, ...(previous.onSale && row.saved === 0 ? {} : { seenQuantity: row.saved }) }));
  }
  return change;
}

