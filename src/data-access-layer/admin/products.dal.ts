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
    return {
      // Drafts join the console with their own tab (listing-drafts U11); until then a list shows only what was on sale.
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
      lowStockProducts: stats.lowStockProducts,
      outOfStockProducts: stats.outOfStockProducts,
      featuredProducts: stats.featuredProducts,
      totalInventoryValue: stats.totalInventoryValue,
    };
  });

  getProductById = cache(async (id: string): Promise<ProductDetails> => {
    const [found, markdown] = await Promise.all([
      productsService.getProductById({ id }),
      promotionService.productMarkdownPaise(id),
    ]);
    // A draft opens in the form from listing-drafts U10; until then it reads as not found here.
    const product = found && toOnSale(found);
    if (!product) {
      throw new Error("Product not found");
    }
    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: product.description ?? "",
      price: product.price,
      // The shop's own markdown, never the resolved price (offers-hardening R3).
      salePrice: markdown ?? undefined,
      currency: product.currency,
      category: product.category,
      tags: product.tags,
      flags: product.flags as ProductFlag[],
      sku: product.sku ?? undefined,
      mrpPaise: product.mrpPaise,
      barcode: product.barcode,
      keyFeatures: product.keyFeatures,
      // The total across every location, active or not — admin truth (R9/D3).
      stock: product.stockLocations.reduce(
        (sum: number, row: { quantity: number }) => sum + row.quantity,
        0
      ),
      lowStockThreshold: product.lowStockThreshold,
      weight: product.weight ?? 0,
      // Read defensively: a malformed stored shape must not take down the form that would let
      // somebody fix it.
      productType: product.productType ?? null,
      kind: product.kind ?? null,
      familyId: product.familyId ?? null,
      brandId: product.brandId ?? null,
      facts: parseStoredFacts(product.facts) as ProductDetails["facts"],
      measurements: parseStoredMeasurements(product.measurements) as ProductDetails["measurements"],
      // Dead photos are dropped rather than shown: they cannot render, and saving the
      // edit form is then what clears them from the row — the re-upload remedy.
      media: renderableMedia((product.media ?? []).map(toProductMediaDto)),
      version: product.version,
      lastEditedAt: product.lastEditedAt,
      lastEditedBy: product.lastEditedBy?.name ?? null,
      teamEditedAt: product.teamEditedAt,
      archivedAt: product.archivedAt,
      thumbnail: isRenderableImageUrl(product.thumbnail) ? product.thumbnail : LOGO.ICON,
      org: {
        id: product.org.id,
        name: product.org.name,
        code: product.org.code,
        handle: "a-shop",
      },
      stockLocations: (product.stockLocations ?? []).map(
        (row: { orgAddressId: string; quantity: number; orgAddress: { name: string; isActive?: boolean; address?: { city: string; pincode: string } } }) => ({
          orgAddressId: row.orgAddressId,
          locationName: row.orgAddress.name,
          city: row.orgAddress.address?.city ?? "",
          pincode: row.orgAddress.address?.pincode ?? "",
          isActive: row.orgAddress.isActive ?? true,
          quantity: row.quantity,
        })
      ),
      createdAt: product.createdAt,
    };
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