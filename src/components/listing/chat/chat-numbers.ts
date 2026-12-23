import { formatCurrency, rupeesToPaise } from "@/lib/format";
import type { ChatReadNumberDTO, ChatReadResult, ChatSetNumbers } from "@server/listing/chat/chat.types";

/** What the numbers card holds while the shop checks it: each box as typed, so nothing is rounded before the shop confirms. */
export interface NumberBoxes {
  price: string;
  mrp: string;
  stock: string;
  weight: string;
}
export const NO_BOXES: NumberBoxes = { price: "", mrp: "", stock: "", weight: "" };

/** A set the shop said ("₹500 for 3"): the figure stays as said and the count rides beside it, never divided (Q16). */
export interface SaidSet {
  count: number;
  /** "set" saves price and Pack of; "each" saves the price for one; null while the shop has not chosen. */
  as: "set" | "each" | null;
}

const GRAMS_PER_KG = 1000;

/** Weight said in kilograms or grams, as grams; no unit is grams ("300"). */
export function gramsOf(amount: number, unit: string | null): number {
  return /^(k\.?g|kilo)/i.test(unit?.trim() ?? "") ? Math.round(amount * GRAMS_PER_KG * 1000) / 1000 : amount;
}

const boxOf = (n: number) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2))));

/** What a read found, as boxes for the shop to check; a kind not said is left empty, never filled in (programme Q18). */
export function boxesFromRead(numbers: readonly ChatReadNumberDTO[], from: NumberBoxes = NO_BOXES): NumberBoxes {
  const next = { ...from };
  for (const n of numbers) {
    if (!Number.isFinite(n.amount) || n.amount < 0) continue;
    if (n.kind === "price") next.price = boxOf(n.amount);
    else if (n.kind === "mrp") next.mrp = boxOf(n.amount);
    else if (n.kind === "stock") next.stock = String(Math.round(n.amount));
    else next.weight = boxOf(gramsOf(n.amount, n.unit));
  }
  return next;
}

export const setOf = (read: Pick<ChatReadResult, "perSet">): SaidSet | null => (read.perSet && read.perSet.count >= 2 ? { count: read.perSet.count, as: null } : null);

/** A rupee amount typed in a box: digits with up to two decimals, above zero; otherwise null. */
export function rupeesOf(text: string): number | null {
  const clean = text.trim().replace(/^₹\s*/, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const amount = Number(clean);
  return amount > 0 ? amount : null;
}

/** A count of pieces typed in a box: a whole number from zero up. */
export function piecesOf(text: string): number | null {
  const clean = text.trim();
  return /^\d+$/.test(clean) ? Number(clean) : null;
}

/** A weight in grams typed in a box: above zero. */
export function gramsOfBox(text: string): number | null {
  const clean = text.trim();
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const grams = Number(clean);
  return grams > 0 ? grams : null;
}

/** "₹150", from rupees as typed; the money seam is the server's, so this only shows. */
export const showRupees = (rupees: number): string => formatCurrency(rupeesToPaise(rupees));

/** The per-piece guide for a set ("₹500 for 3 = ₹167 each", R6): whole rupees, shown beside the set, never sent and never saved (Q16). */
export function guideEach(rupees: number, count: number): string {
  return showRupees(Math.round(rupees / count));
}

export interface NumbersChoice {
  boxes: NumberBoxes;
  location: { id: string; seen: number | null } | null;
  said: SaidSet | null;
  askId: string | null;
  confirmUnusual: boolean;
}

/** The set All correct sends, from the boxes that hold a valid figure; a box that does not is left out, so nothing is invented. */
export function numbersToSend(choice: NumbersChoice): ChatSetNumbers | null {
  const price = rupeesOf(choice.boxes.price);
  const mrp = rupeesOf(choice.boxes.mrp);
  const stock = piecesOf(choice.boxes.stock);
  const weight = gramsOfBox(choice.boxes.weight);
  const out: ChatSetNumbers = {};
  if (price !== null) out.price = price;
  if (mrp !== null) out.mrp = mrp;
  if (weight !== null) out.weightGrams = weight;
  if (stock !== null && choice.location) out.stock = [{ orgAddressId: choice.location.id, quantity: stock, ...(choice.location.seen !== null ? { seenQuantity: choice.location.seen } : {}) }];
  if (price !== null && choice.said?.as === "set") out.packQuantity = choice.said.count;
  if (Object.keys(out).length === 0) return null;
  if (choice.askId) out.askId = choice.askId;
  if (choice.confirmUnusual) out.confirmUnusual = true;
  return out;
}

/** Whether every box that holds something holds a valid figure: a box with a typo blocks All correct rather than being dropped. */
export function boxesAreValid(boxes: NumberBoxes): boolean {
  const ok = (text: string, valid: (t: string) => unknown) => text.trim() === "" || valid(text) !== null;
  return ok(boxes.price, rupeesOf) && ok(boxes.mrp, rupeesOf) && ok(boxes.stock, piecesOf) && ok(boxes.weight, gramsOfBox);
}
