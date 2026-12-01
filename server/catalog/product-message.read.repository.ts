import { prisma } from "@server/shared/prisma";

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
};
