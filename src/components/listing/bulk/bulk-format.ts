import { formatCurrency, formatDate, rupeesToPaise } from "@/lib/format";
import { PUT_ON_SALE_COPY } from "@/components/shared/forms/product/draft-copy";
import type { SaleItem } from "@server/catalog/product-draft.types";
import { BULK_COPY } from "./bulk-copy";

/** "20 Dec": a batch's date in the store's own locale and zone (ux.md `d MMM`). */
export const batchDate = (at: Date | string): string => formatDate(at, { day: "numeric", month: "short" });

/** Rupees as the shop typed them, read back as the store writes money. */
export const rupeesWords = (rupees: number): string => formatCurrency(rupeesToPaise(rupees));

/** "Packed weight, Description" for what a draft still lacks, first two only. */
export const missingNames = (missing: readonly SaleItem[]): string[] => missing.slice(0, 2).map((item) => PUT_ON_SALE_COPY.item[item]);

/** "Green, Blue and Maroon"; past three, "Green, Blue, Maroon and 2 more" (B6 Long content). */
export function namesList(names: readonly (string | null)[]): string {
  const all = names.map((n) => n?.trim() || BULK_COPY.card.untitled);
  if (all.length <= 3) return all.length < 2 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`;
  return `${all.slice(0, 3).join(", ")} ${BULK_COPY.price.andMore(all.length - 3)}`;
}
