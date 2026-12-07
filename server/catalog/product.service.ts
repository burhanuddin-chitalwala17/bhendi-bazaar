import type { Prisma } from "@prisma/client";
/**
 * Server-side Product Service
 *
 * This service encapsulates all business logic related to products.
 */

import { adminProductsRepository } from "@server/catalog/product.repository";
import { productsRepository, type ProductDb, type RawDb } from "@server/catalog/product.read.repository";
import { alertFacts } from "@server/catalog/product-alert.read.repository";
import { categoryRepository } from "@server/catalog/category.read.repository";
import { productPhotoRepository } from "@server/catalog/product-photo.read.repository";
import { productMessageRepository } from "@server/catalog/product-message.read.repository";
import { productCatalogueRepository } from "@server/catalog/product-catalogue.read.repository";
import { collectSubtreeIds } from "@server/catalog/category.tree";
import type { ProductFilter, ProductSuggestion } from "@server/catalog/product.types";
import type { MarketplaceEntry, MarketplaceFill, MarketplaceFilled } from "@server/catalog/admin.product.types";
import {
  resolveProductPrice,
  type PriceContext,
} from "@server/promotions/price-context";
import { DomainError } from "@server/shared/domain-error";
import { catalogueDirty } from "@server/shared/jobs/catalogue-dirty.job";
import { prisma } from "@server/shared/prisma";

/** One product as an automatic answer reads it (product-answers D3): price is the list price in paise; offers are promotions'. */
export interface AnswerProductFacts {
  id: string;
  orgId: string;
  name: string;
  slug: string;
  price: number;
  categoryId: string;
  thumbnail: string;
  onSale: boolean;
  onHand: number;
  /** Its answer on the family's axis ("M", "Indigo"), or null. */
  label: string | null;
}

export interface AnswerProduct extends AnswerProductFacts {
  /** Its family's unarchived members, itself included; empty when it has no family. */
  members: AnswerProductFacts[];
}

export class ProductService {
  /** Price, shop, category and units on hand of live products, for demand-alerts (D1). */
  async alertFacts(productIds: readonly string[]) {
    return await alertFacts(prisma, productIds);
  }

  /**
   * Get all products with optional filtering
   */
  async getProducts(filter: ProductFilter) {
    // Validate filter
    if (filter) {
      this.validateFilter(filter);
    }

    return await productsRepository.getProducts(await this.withSubtree(filter));
  }

  /** How many products a listing holds; the same filter, subtree and visibility as its pages. */
  async countProducts(filter: ProductFilter): Promise<number> {
    this.validateFilter(filter);
    return await productsRepository.countProducts(await this.withSubtree(filter));
  }

  /** A category page lists its whole subtree (category-tree R2); an unknown slug is empty, never "all products". */
  private async withSubtree(filter: ProductFilter): Promise<ProductFilter> {
    if (!filter?.categorySlug) return filter;
    const tree = await categoryRepository.listTree();
    const root = tree.find((c) => c.slug === filter.categorySlug);
    return { ...filter, categoryIds: root ? collectSubtreeIds(tree, root.id) : [] };
  }

  /**
   * Get a single product by slug
   */
  async getProductBySlug(slug: string) {
    if (!slug || typeof slug !== "string") {
      throw new DomainError("Invalid product slug");
    }

    return await productsRepository.getProductBySlug(slug);
  }

  /**
   * Get similar products for recommendations
   */
  async getSimilarProducts(
    slug: string,
    limit = 4
  ) {
    if (!slug || typeof slug !== "string") {
      throw new DomainError("Invalid product slug");
    }

    if (limit < 1 || limit > 20) {
      throw new DomainError("Limit must be between 1 and 20");
    }

    return await productsRepository.getSimilarProducts(slug, limit);
  }

  /**
   * Get hero/featured products for homepage
   */
  async getHeroProducts(limit = 6) {
    if (limit < 1 || limit > 20) {
      throw new DomainError("Limit must be between 1 and 20");
    }

    return await productsRepository.getHeroProducts(limit);
  }

  /**
   * Get products on offer
   */
  async getOfferProducts(limit: number) {
    if (limit !== undefined && (limit < 1 || limit > 50)) {
      throw new DomainError("Limit must be between 1 and 50");
    }

    return await productsRepository.getOfferProducts(limit);
  }

  /**
   * Search products
   */
  async searchProducts(
    query: string,
    limit = 20
  ) {
    if (!query || typeof query !== "string") {
      return [];
    }

    if (query.length < 2) {
      throw new DomainError("Search query must be at least 2 characters");
    }

    // The lean suggestion read, not the listing read: getProducts carries the
    // full include tree and no row cap, so it answered a dropdown with the
    // entire matching catalogue at detail-page cost.
    return await productsRepository.searchProducts(query, limit);
  }

  /**
   * A shop's products that have a SKU, archived included: what a marketplace listing can link to
   * (channel-import D7, decision Q4).
   */
  /** Names of some products, across shops (setup-requests Q22). */
  async namesByIds(ids: readonly string[]): Promise<Map<string, string>> {
    return new Map((await adminProductsRepository.namesByIds(ids)).map((r) => [r.id, r.name]));
  }

  async listWithSku(orgId: string): Promise<Array<{ id: string; sku: string | null; name: string; archived: boolean }>> {
    const rows = await adminProductsRepository.listWithSku(orgId);
    return rows.map((row) => ({ id: row.id, sku: row.sku, name: row.name, archived: row.archivedAt !== null }));
  }

  /** A product being matched to a listing, for the Settle page (product-merge R4). Null when not this org's. */
  async settleFacts(orgId: string, id: string) {
    const row = await adminProductsRepository.settleFacts(orgId, id);
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      sku: row.sku,
      description: row.description,
      pricePaise: row.price,
      imageUrl: row.thumbnail,
      photoUrls: row.media.map((m) => m.ref),
      archived: row.archivedAt !== null,
      categoryId: row.categoryId,
      stock: row.stockLocations.map((l) => ({ locationId: l.orgAddressId, quantity: l.quantity })),
    };
  }

  /** Put copied photos on a product, appended or replacing its images (product-merge D6). */
  async setImages(productId: string, orgId: string, refs: string[], mode: "append" | "replace") {
    await adminProductsRepository.setImages(productId, orgId, refs, mode);
    await catalogueDirty(prisma, [orgId]);
  }

  /** What filling from a marketplace and its card read of a product (marketplace-facts D5, D6). Null when not this org's. */
  async marketplaceFacts(orgId: string, id: string) {
    return await adminProductsRepository.marketplaceFacts(orgId, id);
  }

  /** Only what is still empty, under the row's lock (marketplace-facts D7). Null when not this org's. */
  async fillFromMarketplace(orgId: string, id: string, fill: MarketplaceFill, tx?: Prisma.TransactionClient): Promise<MarketplaceFilled | null> {
    return await adminProductsRepository.fillFromMarketplace(orgId, id, fill, tx);
  }

  /** The owner's choice, change or reset of one answer from the card (marketplace-facts D8). */
  async setMarketplaceAnswer(
    orgId: string,
    id: string,
    column: "facts" | "measurements",
    key: string,
    entry: MarketplaceEntry | Record<string, unknown> | null,
    onlyIfEmpty: boolean,
  ) {
    return await adminProductsRepository.setMarketplaceAnswer(orgId, id, column, key, entry as Record<string, unknown> | null, onlyIfEmpty);
  }

  /** A product's counts per location, archived included (inventory-sync D3): an archived product sends 0 (Q6). */
  async stockForPush(productId: string, db?: ProductDb) {
    return await productsRepository.stockForPush(productId, db);
  }

  /** A page of the shop's live products, as its WhatsApp catalogue is computed from them (whatsapp-catalogue D4). */
  async liveForCatalogue(orgId: string, afterId: string | null, take: number) {
    return await productCatalogueRepository.livePage(orgId, afterId, take);
  }

  /** A shop's every product with its photos' sizes and description, for a channel's bulk counts and runs (bulk-publish D1, D3). */
  async forBulk(orgId: string) {
    return await productCatalogueRepository.forBulk(orgId);
  }

  async orgsOf(productIds: readonly string[]): Promise<string[]> {
    return await productCatalogueRepository.orgsOf(productIds);
  }

  /** What each product's marketplace listings are computed from (channel-listings D3), archived included. */
  async forListing(orgId: string, productIds: readonly string[], db?: ProductDb) {
    return await productsRepository.forListing(orgId, productIds, db);
  }

  /** Undo an answer while it is still the one given (readiness-fix R3). */
  async clearFactIf(orgId: string, id: string, key: string, value: string): Promise<boolean> {
    return await adminProductsRepository.clearFactIf(orgId, id, key, value);
  }

  /** A family's members with what each answers, for adding to it (family-merge Q20). */
  async familyMembers(orgId: string, familyId: string) {
    return await adminProductsRepository.familyMembers(orgId, familyId);
  }

  /** An existing product joins a family, conditionally (family-merge D3). */
  async setFamilyIn(tx: Prisma.TransactionClient, orgId: string, id: string, familyId: string, fromFamilyId: string | null): Promise<boolean> {
    return await adminProductsRepository.setFamilyIn(tx, orgId, id, familyId, fromFamilyId);
  }

  /** The category the card's type question chose; the type follows it (marketplace-facts Q25, Q27). */
  async setCategoryFromMarketplace(orgId: string, id: string, categoryId: string, productType: string | null): Promise<boolean> {
    return await adminProductsRepository.setCategoryFromMarketplace(orgId, id, categoryId, productType);
  }

  /** A shop's products by name, archived included, for matching a marketplace listing (product-merge D3). */
  async listForMatching(orgId: string) {
    const rows = await adminProductsRepository.listForMatching(orgId);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      sku: row.sku,
      pricePaise: row.price,
      imageUrl: row.thumbnail,
      archived: row.archivedAt !== null,
    }));
  }

  /** One product's own values, beside a marketplace listing's (channel-import Q17). Null when not this org's. */
  async compareFacts(orgId: string, id: string) {
    const row = await adminProductsRepository.compareFacts(orgId, id);
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      sku: row.sku,
      pricePaise: row.price,
      imageUrl: row.thumbnail,
      stock: row.stockLocations.reduce((sum, location) => sum + location.quantity, 0),
      archived: row.archivedAt !== null,
    };
  }

  /**
   * One org's products, as a picker offers them — id, name and enough to recognise a row.
   *
   * On the service rather than reachable through the repository because `bidding` asks it when
   * an org chooses what to auction, and a domain is reached through its service
   * ([ADR-0033](../../docs/adr/0033-a-domain-is-reached-through-its-public-surface.md)).
   */
  async listForPicker(args: { orgId: string; search?: string; ids?: string[]; limit?: number }) {
    return await productsRepository.listForPicker(args);
  }

  /**
   * What another domain needs to know before listing a product as something to sell: it exists,
   * it belongs to this org, and it is available. Returns null when any of those fails, so the
   * caller refuses rather than deciding for itself which of the three went wrong.
   *
   * Carries catalog's availability rule, which is the point of asking catalog: an archived
   * product cannot be auctioned either, because bidding is a way of selling and that row is not
   * for sale ([ADR-0029](../../docs/adr/0029-a-product-leaves-sale-by-archiving-not-deletion.md)).
   */
  async listingFacts(productId: string, orgId: string) {
    return await productsRepository.listingFacts(productId, orgId);
  }

  /**
   * Whether a buyer may newly save this product. Asked by `wishlist`; a withdrawn org's product
   * still passes, as it did when wishlist read the row itself.
   */
  async isAvailable(productId: string): Promise<boolean> {
    return await productsRepository.isAvailable(productId);
  }

  /**
   * What the order transaction prices and allocates from, read on the caller's `tx` so the
   * price charged is the price checked (Invariant 1). Checkout asks here rather than reading
   * `Product` itself (ADR-0033).
   */
  async checkoutFacts(productIds: string[], db?: ProductDb) {
    return await productsRepository.checkoutFacts(productIds, db);
  }

  /**
   * Each product's lowest list price from `since` to now, which the platform's share of a discount
   * is worked out on (offers-hardening D7, own-store Q21). Read on the order's `tx`.
   */
  async lowestListPrices(productIds: string[], since: Date, db?: RawDb) {
    return await productsRepository.lowestListPricesSince(productIds, since, db);
  }

  /** The rows `/api/checkout/allocate` plans parcels from. Never sent to the browser as stock figures (A9). */
  async listForAllocation(productIds: string[]) {
    return await productsRepository.listForAllocation(productIds);
  }

  /** The rows `/api/products/check-stock` sums into one availability figure per product. */
  async listForStockCheck(productIds: string[]) {
    return await productsRepository.listForStockCheck(productIds);
  }

  /**
   * How many of these products belong to someone other than this org — zero is the only
   * acceptable answer when an org is naming its own products. Asked by `promotions` before it
   * targets an offer, so one shop cannot discount another's goods.
   */
  async countOutsideOrg(productIds: string[], orgId: string): Promise<number> {
    return await productsRepository.countOutsideOrg(productIds, orgId);
  }

  /** A shop's own products a message names, in the order asked; an archived one is marked, not dropped (comment-automations R8). */
  async forMessage(orgId: string, productIds: readonly string[]): Promise<Array<{ id: string; name: string; slug: string; archived: boolean }>> {
    const rows = new Map((await productMessageRepository.forMessage(orgId, productIds)).map((r) => [r.id, r]));
    return productIds.flatMap((id) => {
      const row = rows.get(id);
      return row ? [{ id, name: row.name, slug: row.slug, archived: row.archivedAt !== null }] : [];
    });
  }

  /** A page of the shop's unarchived products among `productIds`, by name or SKU (whatsapp-campaigns Q24). */
  async searchAmong(orgId: string, productIds: readonly string[], term: string, page: { skip: number; take: number }): Promise<{ products: Array<{ id: string; name: string }>; total: number }> {
    return await productMessageRepository.searchAmong(orgId, productIds, term, page.skip, page.take);
  }

  /** A shop's own products by the slugs in a link a buyer sent (product-answers D1); unknown slugs are dropped. */
  async idsBySlug(orgId: string, slugs: readonly string[]): Promise<Map<string, string>> {
    return new Map((await productMessageRepository.idsBySlug(orgId, slugs)).map((r) => [r.slug, r.id]));
  }

  /** The asked products as an answer card reads them, each with its family's members (product-answers D3); another shop's are never read. */
  async forAnswer(orgId: string, productIds: readonly string[]): Promise<AnswerProduct[]> {
    const { products, members, facts } = await productMessageRepository.forAnswer(orgId, productIds);
    type Row = (typeof products)[number];
    const toFacts = (row: Row): AnswerProductFacts => {
      const axis = row.family?.variantAxis[0];
      const label = axis ? facts.get(row.id)?.facts[axis] : undefined;
      return {
        id: row.id,
        orgId: row.orgId,
        name: row.name,
        slug: row.slug,
        price: row.price,
        categoryId: row.categoryId,
        thumbnail: row.thumbnail,
        onSale: row.archivedAt === null && row.org.isActive && !row.org.isBlocked,
        onHand: row.stockLocations.reduce((sum, s) => sum + s.quantity, 0),
        label: typeof label === "string" && label.trim() ? label.trim() : Array.isArray(label) && label.length ? label.map(String).join("/") : null,
      };
    };
    const byId = new Map(products.map((p) => [p.id, p]));
    return productIds.flatMap((id) => {
      const row = byId.get(id);
      if (!row) return [];
      const family = row.familyId ? members.filter((m) => m.familyId === row.familyId).map(toFacts) : [];
      return [{ ...toFacts(row), members: family }];
    });
  }

  /** Each named product's main photo in this org's library, for a post picture (ai-images/social-posts D1). */
  async mainPhotos(orgId: string, productIds: readonly string[]) {
    return await productPhotoRepository.mainPhotos(orgId, productIds);
  }

  /** Price and owner of each product, for `promotions` to check an offer against a shop's ceiling. */
  async listForPricing(productIds: string[]) {
    return await productsRepository.listForPricing(productIds);
  }

  /**
   * A suggestion row, priced through the one resolver checkout also uses
   * (ADR-0018). Kept pure and separate from the read so the dropdown's price
   * cannot drift from the product page's without a test failing.
   */
  toSuggestion(
    product: {
      id: string;
      slug: string;
      name: string;
      thumbnail: string;
      price: number;
      orgId: string;
      categoryId: string;
    },
    context: PriceContext
  ): ProductSuggestion {
    const { pricePaise, offerPricePaise } = resolveProductPrice(product, context);
    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      thumbnail: product.thumbnail,
      price: pricePaise,
      salePrice: offerPricePaise < pricePaise ? offerPricePaise : undefined,
    };
  }

  /**
   * Validate product filter
   */
  private validateFilter(filter: ProductFilter): void {
    if (filter.minPrice !== undefined && filter.minPrice < 0) {
      throw new DomainError("Minimum price cannot be negative");
    }

    if (filter.maxPrice !== undefined && filter.maxPrice < 0) {
      throw new DomainError("Maximum price cannot be negative");
    }

    if (
      filter.minPrice !== undefined &&
      filter.maxPrice !== undefined &&
      filter.minPrice > filter.maxPrice
    ) {
      throw new DomainError("Minimum price cannot be greater than maximum price");
    }

    if (filter.limit !== undefined && (filter.limit < 1 || filter.limit > 100)) {
      throw new DomainError("Limit must be between 1 and 100");
    }

    if (filter.offset !== undefined && filter.offset < 0) {
      throw new DomainError("Offset cannot be negative");
    }
  }

  /** How many products match a predicate — the fact correction's preview (ADR-0051 D5). */
  async countProductsWhere(where: Prisma.ProductWhereInput): Promise<number> {
    return await adminProductsRepository.countWhere(where);
  }

  /** The facts of every product matching a predicate — the rows a fact correction rewrites. */
  async listProductFactsWhere(where: Prisma.ProductWhereInput) {
    return await adminProductsRepository.listFactsWhere(where);
  }

  /** Writes each product's facts whole, all-or-nothing. */
  async replaceProductFacts(rows: Array<{ id: string; facts: Record<string, unknown> }>): Promise<void> {
    return await adminProductsRepository.replaceFacts(rows);
  }
}

export const productService = new ProductService();

