import type { PageTab } from "@/components/shared/page-tabs";
import type { ProductStats } from "../types";
import { PRODUCT_SHELF_COPY } from "@/components/product/console/console-copy";

export type ProductTabKey = "on_sale" | "low" | "out" | "drafts" | "archived";

/** The params each tab owns; everything else in the URL (search, category) carries across. */
const OWN = ["shelf", "lowStock", "outOfStock", "page"];

const TAB_PARAMS: Record<ProductTabKey, Record<string, string>> = {
  on_sale: {},
  low: { lowStock: "true" },
  out: { outOfStock: "true" },
  drafts: { shelf: "drafts" },
  archived: { shelf: "archived" },
};

/** On sale / Low stock / Sold out / Drafts / Archived, each a URL with its count (listing-drafts Q14). */
export function productTabs(pathname: string, search: URLSearchParams | { toString(): string }, stats: ProductStats): PageTab[] {
  const href = (key: ProductTabKey) => {
    const params = new URLSearchParams(search.toString());
    OWN.forEach((name) => params.delete(name));
    Object.entries(TAB_PARAMS[key]).forEach(([name, value]) => params.set(name, value));
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  };
  return [
    { key: "on_sale", label: PRODUCT_SHELF_COPY.onSale, href: href("on_sale"), count: stats.totalProducts },
    { key: "low", label: PRODUCT_SHELF_COPY.lowStock, href: href("low"), count: stats.lowStockProducts },
    { key: "out", label: PRODUCT_SHELF_COPY.soldOut, href: href("out"), count: stats.outOfStockProducts },
    { key: "drafts", label: PRODUCT_SHELF_COPY.drafts, href: href("drafts"), count: stats.draftProducts },
    { key: "archived", label: PRODUCT_SHELF_COPY.archived, href: href("archived"), count: stats.archivedProducts },
  ];
}
