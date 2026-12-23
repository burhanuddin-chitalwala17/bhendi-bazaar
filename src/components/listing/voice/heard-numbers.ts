import { gramsOf, gramsOfBox, piecesOf, rupeesOf } from "@/components/listing/chat/chat-numbers";
import type { HeardNumber } from "@server/content/voice/voice.types";

/** The numbers a note can bring to the form: the three the form has a field for (an MRP has none here). */
export const HEARD = { PRICE: "price", STOCK: "stock", WEIGHT: "weight" } as const;
export type HeardKind = (typeof HEARD)[keyof typeof HEARD];

/** One number to check: rupees, pieces or grams as heard; `count` is the set a price was said for ("₹500 for 3"). */
export interface HeardRow {
  kind: HeardKind;
  figure: number;
  count: number | null;
}

export interface HeardRows {
  rows: HeardRow[];
  /** Two different prices were heard: the shop types it (V4 Many items). */
  twoPrices: [number, number] | null;
}

const KINDS: readonly HeardKind[] = [HEARD.PRICE, HEARD.STOCK, HEARD.WEIGHT];

/** The figure of each heard number of a kind, as the form would accept it; one that does not parse is dropped, never guessed. */
function figuresOf(numbers: readonly HeardNumber[], kind: HeardKind): Array<{ figure: number; count: number | null }> {
  const out: Array<{ figure: number; count: number | null }> = [];
  for (const n of numbers.filter((item) => item.kind === kind)) {
    const figure =
      kind === HEARD.PRICE ? rupeesOf(n.amount) : kind === HEARD.STOCK ? piecesOf(n.amount) : (() => {
        const amount = Number(n.amount);
        return Number.isFinite(amount) ? gramsOfBox(String(gramsOf(amount, n.unit))) : null;
      })();
    if (figure === null) continue;
    const count = kind === HEARD.PRICE && n.perSet !== null && n.perSet >= 2 ? n.perSet : null;
    if (!out.some((seen) => seen.figure === figure && seen.count === count)) out.push({ figure, count });
  }
  return out;
}

/** What a note's numbers become as rows to check (voice-input Q9, Q18): nothing is filled, and an ambiguous figure is typed. */
export function rowsFromHeard(numbers: readonly HeardNumber[]): HeardRows {
  const rows: HeardRow[] = [];
  let twoPrices: HeardRows["twoPrices"] = null;
  for (const kind of KINDS) {
    const found = figuresOf(numbers, kind);
    if (found.length === 1) rows.push({ kind, ...found[0] });
    else if (found.length > 1 && kind === HEARD.PRICE) twoPrices = [found[0].figure, found[1].figure];
  }
  return { rows, twoPrices };
}

/** What Yes writes into the form's field: weight is kilograms there, the others as heard. */
export function valueFor(row: HeardRow): number {
  return row.kind === HEARD.WEIGHT ? Math.round(row.figure) / 1000 : row.figure;
}
