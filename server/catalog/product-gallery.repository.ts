import { prisma } from "@server/shared/prisma";

/** A read of a draft's gallery, apart from product-lookup.repository.ts, which is at its size pin. */
export class ProductGalleryRepository {
  /** A draft's version and gallery in order, for a device to adopt what the server added to it (video-input D7); null for a product on sale or not this shop's. */
  async galleryOf(orgId: string, id: string) {
    return await prisma.product.findFirst({
      where: { id, orgId, putOnSaleAt: null },
      select: { version: true, media: { orderBy: { position: "asc" }, select: { kind: true, ref: true, isThumbnail: true, slot: true } } },
    });
  }
}

export const productGalleryRepository = new ProductGalleryRepository();
