import { Prisma } from "@prisma/client";
import { BULK_PRICE_MODE, MAX_PRICE_PAISE, type BulkPriceChange } from "@server/catalog/product-bulk.types";

/**
 * The two statements a bulk action runs, split out of `product.repository.ts` so it stays under its pin (ADR-0083). They only build
 * SQL; the repository, the one writer of `Product`, runs them in the caller's transaction (Invariant 5).
 */

/** A bulk command's reach: one shop's products, or (the team) any shop's. */
export interface BulkScope {
  orgId: string | null;
  /** The team leaves archived products alone (ADR-0029); a shop may still edit its own. */
  excludeArchived: boolean;
}

const orgClause = (scope: BulkScope) => (scope.orgId ? Prisma.sql`AND "orgId" = ${scope.orgId}` : Prisma.empty);

/**
 * A bulk price edit as one statement (Q29): every selected row is locked, its new price worked out in SQL, and written only where
 * it is in range, different and allowed. Each row comes back with its before, after and verdict, so the caller can say why one was
 * left. The edit moves the version as a form save does, so a form open on the product is refused rather than undoing it.
 */
export function bulkSetPriceSql(scope: BulkScope, ids: readonly string[], change: BulkPriceChange, editor: { userId: string; team: boolean }, now: Date): Prisma.Sql {
  const after =
    change.mode === BULK_PRICE_MODE.SET
      ? Prisma.sql`${change.pricePaise}::bigint`
      : change.mode === BULK_PRICE_MODE.AMOUNT
        ? Prisma.sql`(price::bigint + ${change.deltaPaise}::bigint)`
        // numeric is exact decimal and ROUND on it is half away from zero.
        : Prisma.sql`ROUND(price::numeric * (100 + ${change.percent}::numeric) / 100)::bigint`;
  return Prisma.sql`
      WITH cand AS (
        SELECT id, "orgId", price AS before, ${after} AS after, "archivedAt" IS NOT NULL AS archived
        FROM "Product" WHERE id = ANY(${[...ids]}::text[]) ${orgClause(scope)} FOR UPDATE
      ), upd AS (
        UPDATE "Product" p SET price = c.after::int,
          -- mrpAfterPriceChange in SQL: moves with a price that is its MRP, keeps a gap, never none -> some.
          "mrpPaise" = CASE WHEN p."mrpPaise" IS NULL THEN NULL WHEN p."mrpPaise" = p.price THEN c.after::int ELSE GREATEST(p."mrpPaise", c.after::int) END,
          version = p.version + 1, "updatedAt" = ${now},
          "lastEditedById" = ${editor.userId}, "lastEditedAt" = ${now}, "teamEditedAt" = ${editor.team ? now : null}
        FROM cand c
        WHERE p.id = c.id AND c.after BETWEEN 1 AND ${MAX_PRICE_PAISE} AND c.after <> c.before
          AND (${!scope.excludeArchived} OR NOT c.archived)
        RETURNING p.id
      )
      SELECT c.id, c."orgId", c.before, c.after, c.archived, u.id IS NOT NULL AS updated
      FROM cand c LEFT JOIN upd u ON u.id = c.id`;
}

/** Archive the selected products in one statement (ADR-0029), leaving out those `held` names (a live bidding event), those already archived and drafts (listing-drafts D7). */
export function bulkArchiveSql(scope: BulkScope, ids: readonly string[], held: readonly string[], now: Date): Prisma.Sql {
  return Prisma.sql`
      WITH cand AS (
        SELECT id, "orgId", name, "archivedAt" IS NOT NULL AS "wasArchived"
        FROM "Product" WHERE id = ANY(${[...ids]}::text[]) AND "putOnSaleAt" IS NOT NULL ${orgClause(scope)} FOR UPDATE
      ), upd AS (
        UPDATE "Product" p SET "archivedAt" = ${now}, "updatedAt" = ${now}
        FROM cand c
        WHERE p.id = c.id AND NOT c."wasArchived" AND NOT (c.id = ANY(${[...held]}::text[]))
        RETURNING p.id
      )
      SELECT c.id, c."orgId", c.name, c."wasArchived", u.id IS NOT NULL AS updated
      FROM cand c LEFT JOIN upd u ON u.id = c.id`;
}
