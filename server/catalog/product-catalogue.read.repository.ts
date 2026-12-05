import { prisma } from "@server/shared/prisma";
import { AVAILABLE, FROM_ACTIVE_ORG } from "@server/catalog/product.visibility";

/**
 * A shop's live products as its WhatsApp catalogue is computed from them (whatsapp-catalogue D4). Its own
 * file because product.read.repository.ts is pinned at its size (tests/unit/file-size.test.ts).
 */
export const productCatalogueRepository = {
  /** One page by id, so a sync walks the whole shop in pages of `take` without an offset. */
  async livePage(orgId: string, afterId: string | null, take: number) {
    return await prisma.product.findMany({
      where: { ...AVAILABLE, ...FROM_ACTIVE_ORG, orgId, ...(afterId ? { id: { gt: afterId } } : {}) },
      select: {
        id: true, orgId: true, slug: true, name: true, description: true, price: true, categoryId: true, familyId: true,
        org: { select: { name: true } },
        brand: { select: { name: true } },
        // Active locations only, as the storefront counts sellable stock (stock-locations D3).
        stockLocations: { where: { orgAddress: { isActive: true } }, select: { quantity: true } },
        media: {
          where: { kind: "IMAGE" },
          orderBy: [{ isThumbnail: "desc" }, { position: "asc" }],
          select: { ref: true, assetId: true, asset: { select: { mimeType: true, transform: true } } },
        },
      },
      orderBy: { id: "asc" },
      take,
    });
  },

  /** Every product of a shop, archived included, with what a channel's photo and text checks read (bulk-publish D1). */
  async forBulk(orgId: string) {
    return await prisma.product.findMany({
      where: { orgId },
      select: {
        id: true, name: true, archivedAt: true, description: true, barcode: true, familyId: true, updatedAt: true,
        media: {
          where: { kind: "IMAGE" },
          // Gallery order, as a marketplace listing takes it (listing-plan D7), not WhatsApp's thumbnail-first.
          orderBy: { position: "asc" },
          select: { asset: { select: { width: true, height: true, transform: true } } },
        },
      },
      orderBy: { id: "asc" },
    });
  },

  /** The shops these products belong to, archived or not, for a stock change's catalogue mark (whatsapp-catalogue D3). */
  async orgsOf(productIds: readonly string[]): Promise<string[]> {
    if (productIds.length === 0) return [];
    const rows = await prisma.product.findMany({ where: { id: { in: [...productIds] } }, select: { orgId: true }, distinct: ["orgId"] });
    return rows.map((row) => row.orgId);
  },
};
