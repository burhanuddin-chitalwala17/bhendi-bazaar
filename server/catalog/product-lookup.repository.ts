import { Prisma } from "@prisma/client";
import { productValueRepository } from "@server/listing/product-value.repository";
import { prisma } from "@server/shared/prisma";
import { ARCHIVED, DRAFTS, NOT_DRAFT, ON_SALE, FROM_ACTIVE_ORG, shelfFilter } from "@server/catalog/product.visibility";
import { PRODUCT_MEDIA_ASSET_SELECT } from "@server/catalog/product.read.repository";
import { ProductFlag } from "@server/catalog/product.flags";
import type { ProductFilters } from "@server/catalog/admin.product.types";

// ✅ Efficient select - only fetch needed fields
const PRODUCT_LIST_SELECT = {
    id: true,
    orgId: true,
    categoryId: true,
    name: true,
    sku: true,
    price: true,
    currency: true,
    // Admin truth: every row, active or not (R9) — summed into `stock` on the way out, and kept
    // per location so a bulk stock edit can send the quantity it saw (Invariant 6).
    stockLocations: { select: { orgAddressId: true, quantity: true } },
    lowStockThreshold: true,
    flags: true,
    thumbnail: true,
    weight: true,
    createdAt: true,
    // The Drafts shelf: what is left before Put on sale reads the row's own text, and the list is newest change first (D16).
    description: true,
    putOnSaleAt: true,
    lastEditedAt: true,
    // The org sees its own archived products and can restore them, so this travels
    // on the org-facing shape (ADR-0029). The buyer-facing DTO never carries it —
    // a buyer is never handed an archived product at all.
    archivedAt: true,
    // The team's mark on a list row, until the shop next saves (product-form D13).
    teamEditedAt: true,
    category: {
        select: { id: true, name: true },
    },
    org: {
        select: { id: true, name: true, code: true },
    },
} satisfies Prisma.ProductSelect;

/** Gallery order is the only order media is ever read in (R16). The asset join is what a VIDEO row's poster and state come from. */
const MEDIA_SELECT = {
    select: { id: true, kind: true, ref: true, description: true, isThumbnail: true, slot: true, asset: PRODUCT_MEDIA_ASSET_SELECT },
    orderBy: { position: "asc" },
} satisfies Prisma.Product$mediaArgs;

/**
 * A read's products with their answers attached from the value rows, where they live since the switch
 * (listing-model/dynamic-form Q16): every caller keeps reading `facts` and `measurements` as before.
 */
export async function withAnswers<T extends { id: string }>(rows: T[], db: Prisma.TransactionClient | typeof prisma = prisma): Promise<Array<T & { facts: Record<string, unknown>; measurements: Record<string, unknown> }>> {
  const answers = await productValueRepository.answersFor(rows.map((r) => r.id), db);
  return rows.map((r) => ({ ...r, facts: answers.get(r.id)?.facts ?? {}, measurements: answers.get(r.id)?.measurements ?? {} }));
}
export async function oneWithAnswers<T extends { id: string }>(row: T | null, db: Prisma.TransactionClient | typeof prisma = prisma) {
  return row ? (await withAnswers([row], db))[0] : null;
}

export const PRODUCT_DETAILS_SELECT = {
    ...PRODUCT_LIST_SELECT,
    slug: true,
    tags: true,
    // The listing vocabulary, including **which level answered each fact**: a value filled in
    // from a brand is convenient until it is wrong on one product and nothing on screen says
    // where it came from (inherited-facts R3).
    productType: true,
    kind: true,
    // Null is a draft (ADR-0088): the console reads both, and the draft commands tell them apart.
    draftStep: true,
    familyId: true,
    brandId: true,
    mrpPaise: true,
    barcode: true,
    keyFeatures: true,
    // Read for a draft's form, which shows the fields still holding a suggestion as marked (ai-listing-assist D15).
    suggestionMarks: true,
    media: MEDIA_SELECT,
    // Who saved last, so the form can say so and refuse a save over it (product-form D6, D7).
    version: true,
    teamEditedAt: true,
    lastEditedBy: { select: { name: true } },
    stockLocations: {
        select: {
            orgAddressId: true,
            quantity: true,
            // City and pincode too, so a read-only view lists the location as the edit form does (stock-locations R9).
            orgAddress: { select: { name: true, isActive: true, address: { select: { city: true, pincode: true } } } },
        },
    },
} satisfies Prisma.ProductSelect;

/** Sum the join rows into the `stock` total every consumer already reads (D3). */
/** A list row: the total, plus each location's count as read, for a compare-and-set edit. */
export function withStockRows<P extends { stockLocations: Array<{ orgAddressId: string; quantity: number }> }>(product: P) {
    return { ...withStockTotal(product), stockByLocation: product.stockLocations };
}

export function withStockTotal<P extends { stockLocations: Array<{ quantity: number }> }>(product: P) {
    const { stockLocations, ...rest } = product;
    return { ...rest, stock: stockLocations.reduce((sum, row) => sum + row.quantity, 0) };
}

/** The product reads that are not the console's, moved out of product.repository.ts, which keeps every write (listing-drafts D1). */
export class ProductLookupRepository {
  /** The categories this org has products on sale in — what its listing defaults are keyed by. */
  async listCategoriesSoldBy(orgId: string): Promise<Array<{ id: string; name: string }>> {
    const rows = await prisma.product.findMany({
      where: { orgId, ...ON_SALE },
      distinct: ["categoryId"],
      select: { category: { select: { id: true, name: true } } },
      orderBy: { category: { name: "asc" } },
    });
    return rows.flatMap((row) => (row.category ? [row.category] : []));
  }

  /** What the Settle page shows of a product being matched (product-merge R4). */
  async settleFacts(orgId: string, id: string) {
    return await prisma.product.findFirst({
      where: { id, orgId, ...NOT_DRAFT },
      select: {
        id: true,
        name: true,
        sku: true,
        description: true,
        price: true,
        thumbnail: true,
        archivedAt: true,
        categoryId: true,
        media: { where: { kind: "IMAGE" }, select: { ref: true }, orderBy: { position: "asc" } },
        stockLocations: { select: { orgAddressId: true, quantity: true } },
      },
    });
  }

  /** What "Where it will sell" reads of the shop's products, drafts too (sale-preview D1): type, answers, a description, the photographs, the stock. */
  async sellBasis(orgId: string, ids: readonly string[]) {
    if (ids.length === 0) return [];
    const rows = await prisma.product.findMany({
      where: { orgId, id: { in: [...ids] } },
      relationLoadStrategy: "join",
      select: {
        id: true, description: true, productType: true, kind: true, familyId: true, putOnSaleAt: true, archivedAt: true, suggestionMarks: true,
        stockLocations: { select: { quantity: true } }, media: { where: { kind: "IMAGE" }, select: { ref: true }, orderBy: { position: "asc" } },
      },
    });
    return await withAnswers(rows);
  }

  /** What a batch's queue row shows of each product it made (bulk-photo-drop D6): one read for all of them, scoped to the shop. */
  async batchRows(orgId: string, ids: readonly string[]) {
    if (ids.length === 0) return [];
    return await prisma.product.findMany({
      where: { orgId, id: { in: [...ids] } },
      select: {
        id: true, name: true, thumbnail: true, version: true, putOnSaleAt: true, categoryId: true, price: true, weight: true,
        description: true, keyFeatures: true, suggestionMarks: true, _count: { select: { stockLocations: true } },
        stockLocations: { select: { orgAddressId: true, quantity: true } },
        media: { select: { kind: true, ref: true, isThumbnail: true }, orderBy: { position: "asc" } },
      },
    });
  }

  /**
   * What the queue's cards and a selection's writes read of the products a batch made (bulk-photo-drop D7, D8): the row, its
   * stock rows and its answers, for the shop's own products only.
   */
  async batchBasis(orgId: string, ids: readonly string[]) {
    if (ids.length === 0) return [];
    const rows = await prisma.product.findMany({
      where: { orgId, id: { in: [...ids] } },
      select: {
        id: true, name: true, thumbnail: true, version: true, putOnSaleAt: true, categoryId: true, price: true, weight: true, description: true,
        productType: true, kind: true, mrpPaise: true, _count: { select: { stockLocations: true } }, stockLocations: { select: { orgAddressId: true, quantity: true } },
      },
    });
    return await withAnswers(rows);
  }

  /** The on-sale price range of each of these categories, in paise (bulk-photo-drop D8). A category with no product on sale is absent. */
  async priceRanges(categoryIds: readonly string[]) {
    if (categoryIds.length === 0) return [];
    return await prisma.$queryRaw<Array<{ categoryId: string; name: string; products: number; low: number; high: number }>>`
      SELECT p."categoryId", c."name", count(*)::int AS "products",
             percentile_cont(0.05) WITHIN GROUP (ORDER BY p."price")::float8 AS "low",
             percentile_cont(0.95) WITHIN GROUP (ORDER BY p."price")::float8 AS "high"
      FROM "Product" p JOIN "Category" c ON c."id" = p."categoryId"
      WHERE p."categoryId" = ANY(${[...categoryIds]}::text[]) AND p."putOnSaleAt" IS NOT NULL AND p."archivedAt" IS NULL AND p."price" IS NOT NULL
      GROUP BY p."categoryId", c."name"`;
  }

  /** Which of these SKUs this org already holds. Archived and drafts included: each keeps its SKU (ADR-0029, ADR-0088). */
  async listSkusTaken(orgId: string, skus: string[]) {
    return await prisma.product.findMany({
      where: { orgId, sku: { in: skus } },
      select: { id: true, sku: true, name: true, archivedAt: true, putOnSaleAt: true },
    });
  }

  /** A count under a predicate the caller owns — the fact correction's preview (inherited-facts R6). */
  async countWhere(where: Prisma.ProductWhereInput): Promise<number> {
    return await prisma.product.count({ where });
  }

  /** The facts of every product under a predicate — the rows a fact correction rewrites. */
  async listFactsWhere(where: Prisma.ProductWhereInput) {
    const rows = await prisma.product.findMany({ where, select: { id: true } });
    const answers = await productValueRepository.answersFor(rows.map((r) => r.id));
    return rows.map((r) => ({ id: r.id, facts: answers.get(r.id)?.facts ?? {} }));
  }

  /** Names of some products, across shops (setup-requests Q22: an issue's reports). */
  async namesByIds(ids: readonly string[]) {
    if (ids.length === 0) return [];
    return await prisma.product.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true } });
  }

  /**
   * Every product of a shop that has a SKU, archived included (ADR-0029): what a marketplace listing
   * can link to by SKU (channel-import D7). A shop's catalogue, not the platform's. Never a draft (listing-drafts D6).
   */
  async listWithSku(orgId: string) {
    return await prisma.product.findMany({
      where: { orgId, sku: { not: null }, ...NOT_DRAFT },
      select: { id: true, sku: true, name: true, archivedAt: true },
    });
  }

  /** Every product of a shop by name, archived included, never a draft: what a listing may be matched to (product-merge D3, listing-drafts D6). */
  async listForMatching(orgId: string) {
    return await prisma.product.findMany({
      where: { orgId, ...NOT_DRAFT },
      select: { id: true, name: true, sku: true, price: true, thumbnail: true, archivedAt: true },
      orderBy: { name: "asc" },
    });
  }

  /** One product as a marketplace listing is compared against (channel-import Q17). */
  async compareFacts(orgId: string, id: string) {
    return await prisma.product.findFirst({
      where: { id, orgId, ...NOT_DRAFT },
      select: { id: true, name: true, sku: true, price: true, thumbnail: true, archivedAt: true, stockLocations: { select: { quantity: true } } },
    });
  }

  /** Every SKU a shop's products hold, drafts and archived included: what a new product's SKU must not clash with. */
  async listSkuHolders(orgId: string) {
    return await prisma.product.findMany({
      where: { orgId, sku: { not: null } },
      select: { sku: true, name: true, archivedAt: true },
    });
  }

  /** The live products holding these SKUs, drafts included: the rows a bulk import updates rather than creates (listing-drafts Q10). */
  async listLiveSkus(orgId: string, skus: string[]) {
    return await prisma.product.findMany({
      where: { orgId, sku: { in: skus }, archivedAt: null },
      select: { id: true, sku: true, price: true, mrpPaise: true },
    });
  }

  /** Every slug, archived included (ADR-0029): an archived product keeps its slug so a restore finds its URL free. */
  async listAllSlugs(): Promise<Array<{ slug: string }>> {
    const rows = await prisma.product.findMany({ where: { slug: { not: null } }, select: { slug: true } });
    return rows.flatMap(({ slug }) => (slug === null ? [] : [{ slug }]));
  }

  /** Gallery rows whose image predates the asset record — the media backfill's input (media-library D3). */
  async listUnlinkedMedia() {
    return await prisma.productMedia.findMany({
      where: { assetId: null },
      select: { id: true, kind: true, ref: true, product: { select: { orgId: true } } },
    });
  }

  /** A sample of unlinked, non-embed gallery refs: enough to tell which store they belong to. */
  async sampleUnlinkedMediaRefs(take: number) {
    return await prisma.productMedia.findMany({
      where: { assetId: null, kind: { not: "YOUTUBE" } },
      select: { ref: true },
      take,
    });
  }

  /** What a suggestion reads of a product: whether it is on sale, and its own saved photographs in gallery order (ai-listing-assist D16, Q35). */
  async assistBasis(orgId: string, id: string) {
    return await prisma.product.findFirst({
      where: { id, orgId },
      select: { putOnSaleAt: true, media: { where: { kind: "IMAGE", assetId: { not: null } }, orderBy: { position: "asc" }, select: { assetId: true } } },
    });
  }

  /** Which shop each of these products belongs to: what a bulk send groups by. */
  async ownersOf(ids: readonly string[], orgId: string | null) {
    return await prisma.product.findMany({
      where: { id: { in: [...ids] }, ...(orgId ? { orgId } : {}) },
      select: { id: true, orgId: true },
    });
  }

  /** The product type most of this org's goods on sale carry, or null (storefront-themes Q44). */
  async mainProductTypeForOrg(orgId: string): Promise<string | null> {
    const rows = await prisma.product.groupBy({
      by: ["productType"],
      where: { orgId, productType: { not: null }, ...ON_SALE, ...FROM_ACTIVE_ORG },
      _count: { _all: true },
      orderBy: [{ _count: { productType: "desc" } }, { productType: "asc" }],
      take: 1,
    });
    return rows[0]?.productType ?? null;
  }

    /**
     * Get paginated list of products with filters
     */
    // the write-side product repository

    async getProducts(filters: ProductFilters) {
        const {
            page = 1,
            limit = 20,
            shelf = "on_sale",
            search,
            categoryId,
            orgId,
            flags,
            lowStock,
            outOfStock,
            productIds,
            sortBy,
            sortOrder,
        } = filters;

        // Build where clause. Stock is an aggregate since stock-locations (D3), so
        // stock-dependent filters and sorts happen in memory below — measured fine at
        // this catalogue size (tens of rows), which was D3's open question.
        const where: Prisma.ProductWhereInput = {
            ...shelfFilter(shelf),
            ...(search && {
                OR: [
                    { name: { contains: search, mode: "insensitive" } },
                    { sku: { contains: search, mode: "insensitive" } },
                ],
            }),
            ...(categoryId && { categoryId }),
            ...(orgId && { orgId }),
            ...(flags && { flags: { hasSome: flags } }),
            // An empty list is a real answer — a caller whose filter matched nothing
            // wants no rows, not every row — so this tests undefined, not truthiness.
            ...(productIds !== undefined && { id: { in: productIds } }),
        };

        // Drafts: the one touched last is the one being worked on (Q15); a photo-only save moves it, which updatedAt misses.
        const orderBy: Prisma.ProductOrderByWithRelationInput | Prisma.ProductOrderByWithRelationInput[] =
            shelf === "drafts" && !sortBy
                ? [{ lastEditedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }]
                : sortBy === "name"
                ? { name: sortOrder || "asc" }
                : sortBy === "price"
                    ? { price: sortOrder || "desc" }
                    : { createdAt: "desc" };

        // Any stock-dependent shape: fetch the (small) matching set, aggregate, then
        // filter/sort/slice in memory.
        if (lowStock || outOfStock || sortBy === "stock") {
            const allProducts = (await prisma.product.findMany({
                where,
                orderBy,
                select: PRODUCT_LIST_SELECT,
                // Product + stockLocations + category + org in one JOIN, not four
                // statements. (The in-memory slice below stands: stock is a sum across
                // stockLocations, so this shape cannot paginate in SQL.)
                relationLoadStrategy: "join",
            })).map(withStockRows);

            let filteredProducts = allProducts;
            if (outOfStock) filteredProducts = filteredProducts.filter((p) => p.stock === 0);
            if (lowStock) {
                filteredProducts = filteredProducts.filter(
                    (p) => p.stock <= p.lowStockThreshold && p.stock > 0
                );
            }
            if (sortBy === "stock") {
                filteredProducts = [...filteredProducts].sort((a, b) =>
                    (sortOrder || "desc") === "desc" ? b.stock - a.stock : a.stock - b.stock
                );
            }

            const total = filteredProducts.length;
            const startIndex = (page - 1) * limit;
            const paginatedProducts = filteredProducts.slice(startIndex, startIndex + limit);

            return {
                products: paginatedProducts,
                pagination: {
                    page,
                    limit,
                    total,
                    totalPages: Math.ceil(total / limit),
                },
            };
        }

        // ✅ Standard query for other filters
        const [products, total] = await Promise.all([
            prisma.product.findMany({
                where,
                orderBy,
                skip: (page - 1) * limit,
                take: limit,
                select: PRODUCT_LIST_SELECT,
                relationLoadStrategy: "join",
            }),
            prisma.product.count({ where }),
        ]);

        return {
            products: products.map(withStockRows),
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        };
    }

    async getProductById(id: string) {
        return await oneWithAnswers(await prisma.product.findUnique({
            where: { id },
            select: PRODUCT_DETAILS_SELECT,
            relationLoadStrategy: "join",
        }));
    }

    /** The copy picker's list: the org's available products, names only (copy-product D3). */
    async listCopyOptions(orgId: string) {
        return await prisma.product.findMany({
            where: { orgId, ...ON_SALE },
            select: { id: true, name: true, sku: true },
            orderBy: { name: "asc" },
        });
    }

    /**
     * How many rows hold a `Restrict` foreign key on this product, per relation —
     * null when there is no such product.
     *
     * These three are the only referrers that do not cascade (ADR-0020): an order
     * line, a promotion target and a bidding event each carry money or attribution,
     * so the database refuses to orphan them. Counted here, through the product's own
     * relations in one round trip, purely so the refusal can name its reason — the
     * foreign keys remain the enforcement, and a count is not a lock.
     */
    async countDeleteBlockers(id: string) {
        const row = await prisma.product.findUnique({
            where: { id },
            select: {
                _count: {
                    select: { orderItems: true, promotionTargets: true, biddingEvents: true, channelListings: true },
                },
            },
        });
        return row?._count ?? null;
    }

    /**
     * Products carrying the team's mark (product-form D13, Q23); the id too when there is just one.
     * Available only: a product the shop archived since is one it has already acted on.
     */
    async teamEditedSummary(orgId: string): Promise<{ count: number; productId: string | null }> {
        const where = { orgId, teamEditedAt: { not: null }, ...ON_SALE } satisfies Prisma.ProductWhereInput;
        const [count, first] = await Promise.all([
            prisma.product.count({ where }),
            prisma.product.findFirst({ where, select: { id: true } }),
        ]);
        return { count, productId: count === 1 ? (first?.id ?? null) : null };
    }

    /**
     * What Home reads of a shop's shelves: how many on sale, how many drafts, and the draft touched last, which the setup
     * list's Continue opens (D16, R18). Three light statements, not the stats' whole load of products.
     */
    async shelfCounts(orgId: string): Promise<{ onSale: number; drafts: number; newestDraftId: string | null }> {
        const [onSale, drafts, newest] = await Promise.all([
            prisma.product.count({ where: { orgId, ...ON_SALE } }),
            prisma.product.count({ where: { orgId, ...DRAFTS } }),
            prisma.product.findFirst({ where: { orgId, ...DRAFTS }, orderBy: [{ lastEditedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }], select: { id: true } }),
        ]);
        return { onSale, drafts, newestDraftId: newest?.id ?? null };
    }

    /**
     * Catalogue statistics, for one org or for the whole platform.
     *
     * The scope is a required argument, and `null` means the whole platform. Making it
     * optional would default to platform-wide, which is the wrong default for a
     * vendor-facing page — and is exactly how an org came to see the platform's product
     * count and inventory value.
     */
    async getStats(orgId: string | null) {
        const scope = orgId ? { orgId } : {};

        // Stock is an aggregate (D3): load the scope's products with their rows and
        // sum in memory — measured fine at this catalogue size.
        // Every figure below is about what is available (ADR-0029): an archived
        // product's stock is real but not sellable, and a low-stock alert on something
        // deliberately archived is noise. Archived is reported as its own count
        // rather than folded in, so no figure is silently ambiguous.
        // "Products" is two numbers once a product can have siblings (variants D6): twenty
        // abayas in five colours is twenty families and a hundred sellable things, and a figure
        // that does not say which it counts is the ambiguous one. The family count is reported
        // beside the sellable one rather than instead of it.
        const [totalProducts, archivedProducts, draftProducts, familyCount, scopedProducts] = await Promise.all([
            prisma.product.count({ where: { ...scope, ...ON_SALE } }),
            prisma.product.count({ where: { ...scope, ...ARCHIVED } }),
            // Drafts are the shop's own shelf: shown apart, never folded into a figure a buyer or the platform reads (R8, D16).
            prisma.product.count({ where: { ...scope, ...DRAFTS } }),
            prisma.productFamily.count({
                where: { retiredAt: null, products: { some: { ...scope, ...ON_SALE } } },
            }),
            prisma.product.findMany({
                where: { ...scope, ...ON_SALE },
                select: {
                    price: true,
                    stockLocations: { select: { quantity: true } },
                    lowStockThreshold: true,
                    flags: true,
                },
            }),
        ]);

        const withTotals = scopedProducts.map(withStockTotal);
        const outOfStockProducts = withTotals.filter((p) => p.stock === 0).length;
        const lowStockProducts = withTotals.filter(
            (p) => p.stock > 0 && p.stock <= p.lowStockThreshold
        ).length;

        const featuredProducts = withTotals.filter((p) =>
            p.flags.includes(ProductFlag.FEATURED)
        ).length;

        const totalInventoryValue = withTotals.reduce((sum, product) => {
            return product.price === null ? sum : sum + product.price * product.stock;
        }, 0);

        return {
            totalProducts,
            archivedProducts,
            draftProducts,
            familyCount,
            lowStockProducts,
            outOfStockProducts,
            featuredProducts,
            totalInventoryValue,
        };
    }
}

export const productLookupRepository = new ProductLookupRepository();
