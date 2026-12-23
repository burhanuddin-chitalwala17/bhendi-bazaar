import { saleMinimum } from "@server/catalog/product.sale-minimum";
import { isRenderableImageUrl } from "@server/catalog/image-paths";
import type { ProductForTable } from "@/components/product/console/types";
import type { VideoRowLine } from "@server/content/video/video.constants";
import type { ProductFlag } from "@/types/shared";
import { LOGO } from "@/lib/config";

/** The columns of a list read that a draft's row is made from (`PRODUCT_LIST_SELECT`, stock summed). */
export interface DraftListRead {
  id: string;
  name: string | null;
  sku: string | null;
  price: number | null;
  currency: string;
  stock: number;
  stockByLocation: Array<{ orgAddressId: string; quantity: number }>;
  lowStockThreshold: number;
  flags: string[];
  thumbnail: string | null;
  weight: number | null;
  description: string | null;
  categoryId: string | null;
  lastEditedAt: Date | null;
  teamEditedAt: Date | null;
  createdAt: Date;
  category: { id: string; name: string } | null;
  org: { id: string; name: string; code: string };
}

/**
 * A draft on the Drafts shelf (listing-drafts D16). Pure, so the row and the draft's own page read one rule: what is left
 * is `saleMinimum` over the row and its stock rows, and nothing here fills in a price or a name the shop never entered.
 */
export function draftRow(draft: DraftListRead, madeByTeam: boolean, videoRead: VideoRowLine | null = null): ProductForTable {
  const missing = saleMinimum(draft, draft.stockByLocation.length);
  return {
    id: draft.id,
    name: draft.name ?? "",
    sku: draft.sku ?? "",
    flags: draft.flags as ProductFlag[],
    price: draft.price,
    currency: draft.currency,
    stock: draft.stock,
    stockByLocation: draft.stockByLocation,
    lowStockThreshold: draft.lowStockThreshold,
    thumbnail: draft.thumbnail !== null && isRenderableImageUrl(draft.thumbnail) ? draft.thumbnail : LOGO.ICON,
    wishlistCount: 0,
    archivedAt: null,
    teamEditedAt: draft.teamEditedAt,
    createdAt: draft.createdAt,
    category: draft.category ?? { id: "", name: "" },
    org: draft.org,
    draft: { missing, lastEditedAt: draft.lastEditedAt, madeByTeam, videoRead },
  };
}
