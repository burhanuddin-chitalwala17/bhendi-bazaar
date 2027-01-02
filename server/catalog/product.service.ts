import type { Prisma } from "@prisma/client";
/**
 * Server-side Product Service
 *
 * This service encapsulates all business logic related to products.
 */

import { adminProductsRepository, type ProductEditor } from "@server/catalog/product.repository";
import { productLookupRepository } from "@server/catalog/product-lookup.repository";
import { productGalleryRepository } from "@server/catalog/product-gallery.repository";
import { productsRepository, type ProductDb, type RawDb } from "@server/catalog/product.read.repository";
import { categoryRepository } from "@server/catalog/category.read.repository";
import { collectSubtreeIds } from "@server/catalog/category.tree";
import type { ProductFilter, ProductSuggestion } from "@server/catalog/product.types";
import { saleMinimum } from "@server/catalog/product.sale-minimum";
import type { BatchProductBasis, BatchProductSummary, CategoryPriceRange } from "@server/catalog/product-batch.types";
import { keepOnSale, onlyOnSale, toOnSale } from "@server/catalog/product.visibility";
import type { MarketplaceEntry, MarketplaceFill, MarketplaceFilled } from "@server/catalog/admin.product.types";
import {
  resolveProductPrice,
  type PriceContext,
} from "@server/promotions/price-context";
import { DomainError } from "@server/shared/domain-error";
import type { DraftSavedDTO } from "@server/catalog/product-draft.types";
import type { SuggestionField, SuggestionFill } from "@server/catalog/suggestion-marks.types";
import { asMarks } from "@server/catalog/suggestion-marks";
import type { ProductSellBasis } from "@server/catalog/product-sell.types";
import { lockedAmong } from "@server/bidding/bidding-lock";

export class ProductService {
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
   * What "Where it will sell" reads of the shop's own products, drafts and archived included (sale-preview D1). A product that is
   * not this shop's is absent from the answer, so the caller can refuse it.
   */
  async sellBases(orgId: string, ids: readonly string[]): Promise<Map<string, ProductSellBasis>> {
    const [rows, held] = await Promise.all([
      productLookupRepository.sellBasis(orgId, ids),
      ids.length === 0 ? new Set<string>() : lockedAmong([...ids], new Date()),
    ]);
    return new Map(rows.map((row) => [row.id, {
      id: row.id, onSale: row.putOnSaleAt !== null, archived: row.archivedAt !== null,
      productType: row.productType, kind: row.kind, familyId: row.familyId, facts: row.facts,
      description: row.description ?? "", photoRefs: row.media.map((m) => m.ref),
      stock: row.stockLocations.reduce((sum, r) => sum + r.quantity, 0), biddingHeld: held.has(row.id),
      suggestionMarks: Object.keys(asMarks(row.suggestionMarks)).length,
    }]));
  }

  /** Names of some products, across shops (setup-requests Q22); null for a draft not yet named. */
  async namesByIds(ids: readonly string[]): Promise<Map<string, string | null>> {
    return new Map((await productLookupRepository.namesByIds(ids)).map((r) => [r.id, r.name]));
  }

  /**
   * What a batch's queue shows of the products it made, by id (bulk-photo-drop D6). A product absent from the answer was
   * removed. `missing` is the sale minimum's own rule, so the queue and Put on sale cannot disagree.
   */
  async batchSummaries(orgId: string, ids: readonly string[]): Promise<Map<string, BatchProductSummary>> {
    const rows = await productLookupRepository.batchRows(orgId, ids);
    return new Map(rows.map((row) => {
      const onSale = row.putOnSaleAt !== null;
      return [row.id, {
        id: row.id, name: row.name, thumbnail: row.thumbnail, description: row.description, keyFeatures: row.keyFeatures, media: row.media, weight: row.weight, price: row.price, version: row.version, onSale, categoryId: row.categoryId, marked: Object.keys(asMarks(row.suggestionMarks)).length, stock: row.stockLocations,
        missing: onSale ? [] : saleMinimum(row, row._count.stockLocations),
      }];
    }));
  }

  /**
   * The same products as `batchSummaries`, with what the queue's cards and a selection's writes need (bulk-photo-drop D7, D8):
   * the type, the answers, the money and the stock rows. One read, scoped to the shop; a removed product is absent.
   */
  async batchBasis(orgId: string, ids: readonly string[]): Promise<Map<string, BatchProductBasis>> {
    const rows = await productLookupRepository.batchBasis(orgId, ids);
    return new Map(rows.map((row) => {
      const onSale = row.putOnSaleAt !== null;
      return [row.id, {
        id: row.id, name: row.name, thumbnail: row.thumbnail, price: row.price, version: row.version, onSale,
        missing: onSale ? [] : saleMinimum(row, row._count.stockLocations),
        productType: row.productType, kind: row.kind, categoryId: row.categoryId, mrpPaise: row.mrpPaise, weight: row.weight,
        facts: row.facts, measurements: row.measurements, stock: row.stockLocations,
      }];
    }));
  }

  /** The on-sale price range of a shop-independent category, for "unusual for {category}" (bulk-photo-drop D8). */
  async priceRanges(categoryIds: readonly string[]): Promise<Map<string, CategoryPriceRange>> {
    const rows = await productLookupRepository.priceRanges([...new Set(categoryIds)]);
    return new Map(rows.map((row) => [row.categoryId, row]));
  }

  /**
   * A draft made by a batch, in the caller's transaction (bulk-photo-drop D5): its photographs in order, the first the cover,
   * the family its colours share and this one's colour. Nothing is read here, so a worker's transaction holds no read it
   * could have done before; it names no editor, as no one was at the form.
   */
  async batchDraftIn(tx: Prisma.TransactionClient, orgId: string, draft: { photoRefs: string[]; familyId: string | null; colour: string | null }): Promise<DraftSavedDTO> {
    return await adminProductsRepository.createDraftIn(tx, orgId, {
      media: draft.photoRefs.map((ref, i) => ({ kind: "IMAGE" as const, ref, isThumbnail: i === 0 })),
      ...(draft.familyId ? { familyId: draft.familyId } : {}),
      ...(draft.colour ? { answers: { facts: { colour: { value: draft.colour, origin: "product" } } as never, measurements: {} as never } } : {}),
    }, null);
  }

  /**
   * A shop's products that have a SKU, archived included: what a marketplace listing can link to
   * (channel-import D7, decision Q4). A draft cannot be linked (listing-drafts D6).
   */
  async listWithSku(orgId: string): Promise<Array<{ id: string; sku: string | null; name: string; archived: boolean }>> {
    const rows = onlyOnSale(await productLookupRepository.listWithSku(orgId));
    return rows.map((row) => ({ id: row.id, sku: row.sku, name: row.name, archived: row.archivedAt !== null }));
  }

  /** Every SKU this shop's products hold, drafts and archived included: what a new product's SKU must not clash with. */
  async skuHolders(orgId: string): Promise<Array<{ sku: string; name: string | null; archived: boolean }>> {
    const rows = await productLookupRepository.listSkuHolders(orgId);
    return rows.flatMap((row) => (row.sku === null ? [] : [{ sku: row.sku, name: row.name, archived: row.archivedAt !== null }]));
  }

  /**
   * What a suggestion fills of a draft, each field only where it is still empty (ai-listing-assist D15). Listing's assistant
   * calls this with the parsed reply's fields and a category the shop may use (it checks neither); a product on sale is never changed here (Q9), and the version never moves.
   */
  async applySuggestion(orgId: string, id: string, writingId: string, fill: SuggestionFill): Promise<SuggestionField[]> {
    return await adminProductsRepository.applySuggestion(id, orgId, writingId, fill);
  }

  /**
   * What a suggestion needs of a product (ai-listing-assist D16): on sale or not, and its own photograph ids in order,
   * never a request's. Null when it is not this shop's.
   */
  async assistBasis(orgId: string, id: string): Promise<{ onSale: boolean; photoAssetIds: string[] } | null> {
    const found = await productLookupRepository.assistBasis(orgId, id);
    return found && { onSale: found.putOnSaleAt !== null, photoAssetIds: found.media.flatMap((m) => (m.assetId ? [m.assetId] : [])) };
  }

  /** A draft's version and gallery as the device holds them to adopt (video-input D7); null for a product on sale. */
  async galleryOf(orgId: string, id: string) {
    return await productGalleryRepository.galleryOf(orgId, id);
  }

  /** The shop a product belongs to, for the admin twins that ask on its behalf (Q37); null when there is no such product. */
  async ownerOf(id: string): Promise<string | null> {
    return (await productLookupRepository.ownersOf([id], null))[0]?.orgId ?? null;
  }

  /**
   * Items the shop already holds, added to the end of a draft's gallery (video-input D6, D7): what is not there yet, up to the gallery's
   * limit, never as the cover when it is a video. Moves the version, so a device adopts it before its next autosave. Null when the
   * product is not this shop's draft (a product on sale takes nothing here: it reaches buyers only through Save, hld.md D10).
   */
  async appendToGallery(orgId: string, id: string, items: ReadonlyArray<{ kind: "IMAGE" | "VIDEO"; ref: string }>, editor: ProductEditor | null) {
    return await adminProductsRepository.appendToGallery(id, orgId, items, editor);
  }

  /** How many more items this shop's product can take in its gallery, on sale or not (video-input D6). */
  async galleryRoom(orgId: string, id: string): Promise<number> {
    return await adminProductsRepository.galleryRoom(id, orgId);
  }

  /** A product being matched to a listing, for the Settle page (product-merge R4). Null when not this org's. */
  async settleFacts(orgId: string, id: string) {
    // A draft is never matched to a listing (listing-drafts D6): it reads as not this org's.
    const found = await productLookupRepository.settleFacts(orgId, id);
    const row = found && toOnSale(found);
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
  }

  /** What filling from a marketplace and its card read of a product (marketplace-facts D5, D6). Null when not this org's. */
  async marketplaceFacts(orgId: string, id: string) {
    const found = await adminProductsRepository.marketplaceFacts(orgId, id);
    return found && toOnSale(found);
  }

  /**
   * The same read for a draft too, not narrowed: a draft may have no name or category yet and still be asked about
   * (ai-listing-assist D14). Never for a surface a buyer or a marketplace reaches. Null when not this org's.
   */
  async factsIncludingDraft(orgId: string, id: string) {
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

  /** What each product's marketplace listings are computed from (channel-listings D3), archived included. */
  async forListing(orgId: string, productIds: readonly string[], db?: ProductDb) {
    // A draft is never listed (listing-drafts D6); a blank description reads as "".
    return onlyOnSale(await productsRepository.forListing(orgId, productIds, db)).map((row) => ({ ...row, description: row.description ?? "" }));
  }

  /** Undo an answer while it is still the one given (readiness-fix R3). */
  async clearFactIf(orgId: string, id: string, key: string, value: string): Promise<boolean> {
    return await adminProductsRepository.clearFactIf(orgId, id, key, value);
  }

  /** A family's members with what each answers, for adding to it (family-merge Q20). */
  async familyMembers(orgId: string, familyId: string) {
    return onlyOnSale(await adminProductsRepository.familyMembers(orgId, familyId));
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
    const rows = onlyOnSale(await productLookupRepository.listForMatching(orgId));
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
    const found = await productLookupRepository.compareFacts(orgId, id);
    const row = found && toOnSale(found);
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

  /** Which of these were never put on sale. Asked by `cart`, which keeps archived lines on purpose (D5). */
  async draftsAmong(productIds: string[]): Promise<Set<string>> {
    const refused = await productsRepository.notOnSaleAmong(productIds);
    return new Set(refused.flatMap((row) => (row.draft ? [row.id] : [])));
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
    const { products, stockRows } = await productsRepository.listForAllocation(productIds);
    return { products: keepOnSale(products, "listForAllocation"), stockRows };
  }

  /** The rows `/api/products/check-stock` sums into one availability figure per product. */
  async listForStockCheck(productIds: string[]) {
    const { products, stockRows } = await productsRepository.listForStockCheck(productIds);
    return { products: keepOnSale(products, "listForStockCheck"), stockRows };
  }

  /**
   * How many of these products belong to someone other than this org — zero is the only
   * acceptable answer when an org is naming its own products. Asked by `promotions` before it
   * targets an offer, so one shop cannot discount another's goods.
   */
  async countOutsideOrg(productIds: string[], orgId: string): Promise<number> {
    return await productsRepository.countOutsideOrg(productIds, orgId);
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
    return await productLookupRepository.countWhere(where);
  }

  /** The facts of every product matching a predicate — the rows a fact correction rewrites. */
  async listProductFactsWhere(where: Prisma.ProductWhereInput) {
    return await productLookupRepository.listFactsWhere(where);
  }

  /** Writes each product's facts whole, all-or-nothing. */
  async replaceProductFacts(rows: Array<{ id: string; facts: Record<string, unknown> }>): Promise<void> {
    return await adminProductsRepository.replaceFacts(rows);
  }
}

export const productService = new ProductService();

