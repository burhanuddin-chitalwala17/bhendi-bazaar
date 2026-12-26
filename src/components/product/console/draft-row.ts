import type { SaleItem } from "@server/catalog/product-draft.types";
import { saleMinimum } from "@server/catalog/product.sale-minimum";
import { PUT_ON_SALE_COPY } from "@/components/shared/forms/product/draft-copy";
import { DRAFTS_LIST_COPY } from "./console-copy";

/** "just now", "3 hours ago": how long since a draft changed, in ux.md's words (S1 row). `now` comes from `useClock`, never read here. */
export function agoWords(at: Date | string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return DRAFTS_LIST_COPY.ago.justNow;
  if (minutes < 60) return DRAFTS_LIST_COPY.ago.minutes(minutes);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return DRAFTS_LIST_COPY.ago.hours(hours);
  return DRAFTS_LIST_COPY.ago.days(Math.floor(hours / 24));
}

/** What a missing item is called to the shop: "Packed weight", "Photo" (ux.md copy deck). */
export const itemName = (item: SaleItem): string => PUT_ON_SALE_COPY.item[item];

/** A draft row's "{n} things left · {first two}", or "Ready to put on sale" when nothing is (S1 Success, Long content). */
export function thingsLeftLine(missing: readonly SaleItem[]): string {
  if (missing.length === 0) return DRAFTS_LIST_COPY.ready;
  return DRAFTS_LIST_COPY.thingsLeftNamed(missing.length, missing.slice(0, 2).map(itemName));
}

/** What a draft's own page still lacks, from the details the form opens on (the same rule as the list's row). */
export function missingOfDetails(product: {
  media: ReadonlyArray<{ kind: string }>;
  name: string;
  category: { id: string };
  price: number;
  weight: number;
  description: string;
  stockLocations: readonly unknown[];
}): SaleItem[] {
  return saleMinimum(
    {
      thumbnail: product.media.some((item) => item.kind === "IMAGE") ? "x" : null,
      name: product.name,
      categoryId: product.category.id || null,
      price: product.price > 0 ? product.price : null,
      weight: product.weight > 0 ? product.weight : null,
      description: product.description,
    },
    product.stockLocations.length,
  );
}
