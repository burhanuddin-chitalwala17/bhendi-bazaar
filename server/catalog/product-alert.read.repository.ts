import type { Prisma } from "@prisma/client";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { priceCutSpec } from "@server/shared/jobs/demand-alerts.job";

type Cut = { productId: string; fromPaise: number; toPaise: number };

/** A lower list price may be a price drop: one job per save or bulk edit, on its transaction (demand-alerts D1). */
export async function enqueuePriceCuts(tx: Prisma.TransactionClient, cuts: readonly Cut[]): Promise<void> {
  const lower = cuts.filter((c) => c.toPaise < c.fromPaise);
  if (lower.length > 0) await enqueue(tx, priceCutSpec, { cuts: lower });
}

/** The form save's cut: the price before it, read under the version claim the save already holds. */
export async function enqueuePriceCut(tx: Prisma.TransactionClient, productId: string, toPaise: number): Promise<void> {
  const before = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { price: true } });
  await enqueuePriceCuts(tx, [{ productId, fromPaise: before.price, toPaise }]);
}

/** What prices a product and whether it is on sale and in stock: demand-alerts' check (D1). Archived ones are left out. */
export async function alertFacts(db: Pick<Prisma.TransactionClient, "product">, productIds: readonly string[]) {
  if (productIds.length === 0) return [];
  const rows = await db.product.findMany({
    where: { id: { in: [...productIds] }, archivedAt: null },
    select: { id: true, name: true, slug: true, price: true, orgId: true, categoryId: true, stockLocations: { select: { quantity: true } } },
  });
  return rows.map(({ stockLocations, ...p }) => ({ ...p, onHand: stockLocations.reduce((sum, s) => sum + s.quantity, 0) }));
}
