// lib/data-access/products.dal.ts

import { onlyOnSale, toOnSale } from "@server/catalog/product.visibility";
import { cache } from "react";
import { productsService } from "@server/catalog/admin.product.service";
import type { ProductDetails, ProductFilters, ProductForTable, ProductStats } from "@/components/product/console/types";
import type { Pagination } from "@/types/shared";
import { ProductFlag } from "@/types/shared";
import { loadPriceContext, resolveProductPrice } from "@server/promotions/price-context";
import { wishlistService } from "@server/wishlist/wishlist.service";
import { promotionService } from "@server/promotions/promotion.service";
import { isRenderableImageUrl, renderableMedia } from "@server/catalog/image-paths";
import { toProductMediaDto } from "@server/catalog/media";
import { parseStoredFacts, parseStoredMeasurements } from "@server/listing/listing-facts";
import { LOGO } from "@/lib/config";
import { DomainError, NotFoundError } from "@server/shared/domain-error";
import type { NotReadyReason } from "@server/listing/channel-readiness.service";
import { orgChannelSummaryDAL } from "@/data-access-layer/org/channel-summary.dal";
import type { ProductCopyOption, ProductCopySource } from "@server/catalog/admin.product.types";

/**
 * What a buyer pays, for the product table — resolved through the same function the storefront
 * uses (ADR-0018), platform campaigns included. Display only: the edit form reads the shop's own
 * markdown instead, since saving a campaign's price would make the shop fund it.
 */
const buyerPriceOf = (
  product: { id: string; price: number; orgId: string; categoryId: string },
  context: Awaited<ReturnType<typeof loadPriceContext>>
): number | undefined => {
  const { pricePaise, offerPricePaise } = resolveProductPrice(product, context);
  return offerPricePaise < pricePaise ? offerPricePaise : undefined;
};

/**
 * The filters that decide *which* products before the catalog query, as ids from the domain that
 * owns the answer: saves from wishlist, readiness from listing (ADR-0012). Both set: both must hold.
 */
async function idsInScope(filters: ProductFilters): Promise<{ productIds?: string[]; notReady?: Map<string, NotReadyReason[]> }> {
  const [saved, notReady] = await Promise.all([
    filters.wishlistedOnly ? wishlistService.listSavedProductIds(filters.orgId) : undefined,
    filters.notReadyOn && filters.orgId ? orgChannelSummaryDAL.notReadyOn(filters.orgId, filters.notReadyOn) : undefined,
  ]);
  if (!notReady) return { productIds: saved };
  const refused = [...notReady.keys()];
  if (!saved) return { productIds: refused, notReady };
  const savedSet = new Set(saved);
  return { productIds: refused.filter((id) => savedSet.has(id)), notReady };
}

/** What the catalog query filters on itself; the rest became ids above. */
function catalogPart(filters: ProductFilters) {
  const { wishlistedOnly, notReadyOn, ...rest } = filters;
  void wishlistedOnly;
  void notReadyOn;
  return rest;
}

import { productDetails } from "./product-details";
import { draftRow, type DraftListRead } from "./product-rows";
import { videoReadService } from "@server/content/video/video-read.service";
import { productMeasureService } from "@server/listing/product-measure.service";
import { batchService } from "@server/listing/bulk/batch.service";
import type { BatchOfDTO } from "@server/listing/bulk/batch.types";
import { MADE_AS } from "@server/listing/product-measure.types";

class ProductsDAL {
  // ✅ React cache - deduplicates requests in same render
  getProducts = cache(async (filters: ProductFilters): Promise<{ products: ProductForTable[]; pagination: Pagination }> => {
    // "Wishlisted only" decides which page comes back, so it has to be resolved before
    // the catalog query rather than merged in after it like the demand column. The
    // wishlist domain answers in ids and catalog filters on them, so neither learns to
    // read the other's table (ADR-0012).
    const { productIds, notReady } = await idsInScope(filters);
    const catalogFilters = catalogPart(filters);

    const [{ products, pagination }, context] = await Promise.all([
      productsService.getProducts({ ...catalogFilters, productIds }),
      loadPriceContext(),
    ]);
    // Second round trip, not a join: saves live in the wishlist domain and are read
    // through its service (ADR-0012). Only the ids on this page, so the query is
    // bounded by the page size however large the catalogue grows.
    const saves = await wishlistService.countSavesByProduct(products.map((p) => p.id));
    // The Drafts shelf is the one list that meets rows with no price or name: they take their own shape, never the buyer's.
    if (filters.shelf === "drafts") {
      const [made, videos, batches] = await Promise.all([
        productMeasureService.madeAs(products.map((p) => p.id)),
        // D10: a draft's row says its newest video is being watched or is ready to check; content answers, the rows join here.
        videoReadService.statesFor(products.map((p) => p.id)),
        // R14: a batch's drafts say which batch (bulk-photo-drop D13). Only the shop's own batches are read; the platform's list has none.
        filters.orgId ? batchService.batchOf(filters.orgId, products.map((p) => p.id)) : new Map<string, BatchOfDTO>(),
      ]);
      return {
        products: products.map((draft) => ({ ...draftRow(draft as unknown as DraftListRead, made.get(draft.id) === MADE_AS.TEAM, videos.get(draft.id) ?? null), batch: batches.get(draft.id) ?? null })),
        pagination,
      };
    }
    return {
      products: onlyOnSale(products).map((product) => ({
        id: product.id,
        name: product.name,
        sku: product.sku || "",
        flags: product.flags as ProductFlag[],
        price: product.price,
        salePrice: buyerPriceOf(product, context),
        currency: product.currency,
        stock: product.stock,
        stockByLocation: product.stockByLocation,
        lowStockThreshold: product.lowStockThreshold,
        // A dead store URL would throw in next/image and blank the whole list.
        thumbnail: isRenderableImageUrl(product.thumbnail) ? product.thumbnail : LOGO.ICON,
        wishlistCount: saves.get(product.id) ?? 0,
        archivedAt: product.archivedAt,
        teamEditedAt: product.teamEditedAt,
        createdAt: product.createdAt,
        category: product.category,
        org: product.org,
        ...(notReady && { notReady: notReady.get(product.id) ?? [] }),
      })), pagination
    };
  });

  /**
   * Every product a list's filters match, for "Select all" (design-system Q35): the ids the server
   * found itself, never the browser's. More than `cap` is refused rather than cut, so an action
   * never lands on an arbitrary part of what the shop asked for.
   */
  matchingIds = async (filters: ProductFilters & { orgId: string }, cap: number): Promise<string[]> => {
    const { productIds } = await idsInScope(filters);
    const { products } = await productsService.getProducts({ ...catalogPart(filters), productIds, page: 1, limit: cap + 1 });
    if (products.length > cap) throw new DomainError(`That is more than ${cap} products. Narrow the list with a filter and try again.`, { status: 422 });
    return products.map((p) => p.id);
  };

  /** `null` means every org — only a platform page may ask for that. */
  getStats = cache(async (orgId: string | null): Promise<ProductStats> => {
    const stats = await productsService.getStats(orgId);
    return {
      totalProducts: stats.totalProducts,
      familyCount: stats.familyCount,
      archivedProducts: stats.archivedProducts,
      draftProducts: stats.draftProducts,
      lowStockProducts: stats.lowStockProducts,
      outOfStockProducts: stats.outOfStockProducts,
      featuredProducts: stats.featuredProducts,
      totalInventoryValue: stats.totalInventoryValue,
    };
  });

  /** A product on sale or archived. A draft is not found here: it has its own page (listing-drafts U11). */
  getProductById = cache(async (id: string): Promise<ProductDetails> => {
    const [found, markdown] = await Promise.all([
      productsService.getProductById({ id }),
      promotionService.productMarkdownPaise(id),
    ]);
    const product = found && toOnSale(found);
    if (!product) {
      throw new Error("Product not found");
    }
    return productDetails(product, markdown);
  });

  /** What the form opens on: a draft, read as empty where nothing was entered (R4), or a product on sale. */
  getEditableById = cache(async (id: string): Promise<ProductDetails> => {
    const [found, markdown] = await Promise.all([
      productsService.getProductById({ id }),
      promotionService.productMarkdownPaise(id),
    ]);
    return productDetails(found, markdown);
  });

  /**
   * `null` when the id is unknown or another org's: `copyFrom` is a query string anyone
   * can edit, and a stale link should open a blank form rather than an error page.
   */
  getCopySource = cache(async (id: string, orgId: string): Promise<ProductCopySource | null> => {
    try {
      return await productsService.getCopySource(id, orgId);
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  });

  getCopyOptions = cache(async (orgId: string): Promise<ProductCopyOption[]> =>
    productsService.listCopyOptions(orgId)
  );
}

export const adminProductsDAL = new ProductsDAL();