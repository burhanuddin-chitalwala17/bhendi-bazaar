import type { Prisma } from "@prisma/client";

import { prisma } from "@server/shared/prisma";

/** The one way to reach `BackInStockRequest` (product-answers D5). */
export const backInStockRepository = {
  /** Answers whether it was new; a second tap keeps the first request and its evidence. */
  async record(input: { orgId: string; productId: string; platform: string; personKey: string; consentEvidence: Prisma.InputJsonObject }): Promise<boolean> {
    const { count } = await prisma.backInStockRequest.createMany({ data: [input], skipDuplicates: true });
    return count === 1;
  },

  /** Who asked for one product, a page at a time by id: demand-alerts' `askedBackInStock` (D2). */
  async askersPage(orgId: string, productId: string, afterId: string | null, take: number): Promise<{ id: string; platform: string; personKey: string }[]> {
    return prisma.backInStockRequest.findMany({
      where: { orgId, productId, ...(afterId ? { id: { gt: afterId } } : {}) },
      select: { id: true, platform: true, personKey: true },
      orderBy: { id: "asc" },
      take,
    });
  },

  async forgetPerson(platform: string, personKey: string): Promise<number> {
    const { count } = await prisma.backInStockRequest.deleteMany({ where: { platform, personKey } });
    return count;
  },
};
