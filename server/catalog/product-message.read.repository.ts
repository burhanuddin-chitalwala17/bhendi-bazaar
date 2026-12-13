import { prisma } from "@server/shared/prisma";
import { productValueRepository } from "@server/listing/product-value.repository";
import type { ProductAnswers } from "@server/listing/product-value.repository";

const ANSWER_SELECT = {
  id: true,
  orgId: true,
  name: true,
  slug: true,
  price: true,
  categoryId: true,
  thumbnail: true,
  archivedAt: true,
  familyId: true,
  family: { select: { variantAxis: true } },
  org: { select: { isActive: true, isBlocked: true } },
  stockLocations: { select: { quantity: true } },
} as const;

/**
 * Products as a message names them (comment-automations D4). Its own file because product.read.repository.ts
 * is pinned at its size (tests/unit/file-size.test.ts).
 */
export const productMessageRepository = {
  /** A shop's own products by id, archived ones included with `archivedAt`: the caller drops them (R8). */
  async forMessage(orgId: string, productIds: readonly string[]) {
    if (productIds.length === 0) return [];
    return await prisma.product.findMany({
      where: { orgId, id: { in: [...productIds] } },
      select: { id: true, name: true, slug: true, archivedAt: true },
    });
  },

  /** A page of the shop's unarchived products among `productIds` whose name or SKU holds `term`, by name (whatsapp-campaigns Q24). */
  async searchAmong(orgId: string, productIds: readonly string[], term: string, skip: number, take: number) {
    if (productIds.length === 0) return { products: [], total: 0 };
    const where = {
      orgId,
      id: { in: [...productIds] },
      archivedAt: null,
      OR: [{ name: { contains: term, mode: "insensitive" as const } }, { sku: { contains: term, mode: "insensitive" as const } }],
    };
    const [products, total] = await Promise.all([
      prisma.product.findMany({ where, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }], skip, take }),
      prisma.product.count({ where }),
    ]);
    return { products, total };
  },

  /** A shop's own products by slug, for a product link a buyer sent (product-answers D1). */
  async idsBySlug(orgId: string, slugs: readonly string[]) {
    if (slugs.length === 0) return [];
    return await prisma.product.findMany({ where: { orgId, slug: { in: [...slugs] } }, select: { id: true, slug: true } });
  },

  /** The asked products and their families' unarchived members, with stock and the family's axis answers (product-answers D3). */
  async forAnswer(orgId: string, productIds: readonly string[]) {
    if (productIds.length === 0) return { products: [], members: [], facts: new Map<string, ProductAnswers>() };
    const products = await prisma.product.findMany({ where: { orgId, id: { in: [...productIds] } }, select: ANSWER_SELECT });
    const familyIds = [...new Set(products.flatMap((p) => (p.familyId ? [p.familyId] : [])))];
    const members = familyIds.length
      ? await prisma.product.findMany({ where: { orgId, familyId: { in: familyIds }, archivedAt: null }, select: ANSWER_SELECT, orderBy: { name: "asc" } })
      : [];
    const facts = await productValueRepository.answersFor([...new Set([...products, ...members].map((p) => p.id))]);
    return { products, members, facts };
  },
};
