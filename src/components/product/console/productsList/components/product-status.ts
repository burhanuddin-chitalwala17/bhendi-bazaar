import type { StatusTone } from "@/components/shared/badges/StatusBadge";
import { DRAFTS_LIST_COPY, PRODUCT_SHELF_COPY } from "@/components/product/console/console-copy";

/** A product's one-word state on the list. A draft is a draft; archived wins over stock; then sold out, low, on sale. */
export function productStatus(p: { archivedAt: Date | string | null; stock: number; lowStockThreshold: number; draft?: unknown }): { label: string; tone: StatusTone } {
  if (p.draft) return { label: DRAFTS_LIST_COPY.badge, tone: "info" };
  if (p.archivedAt) return { label: PRODUCT_SHELF_COPY.archived, tone: "neutral" };
  if (p.stock === 0) return { label: PRODUCT_SHELF_COPY.soldOut, tone: "neutral" };
  if (p.stock <= p.lowStockThreshold) return { label: PRODUCT_SHELF_COPY.lowStock, tone: "warning" };
  return { label: PRODUCT_SHELF_COPY.onSale, tone: "success" };
}
