import { Prisma } from "@prisma/client";
import { productValueRepository } from "@server/listing/product-value.repository";
import { prisma } from "@server/shared/prisma";
import { ON_SALE, NOT_DRAFT, FROM_ACTIVE_ORG } from "@server/catalog/product.visibility";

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
      select: { id: true, sku: true },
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
}

export const productLookupRepository = new ProductLookupRepository();
