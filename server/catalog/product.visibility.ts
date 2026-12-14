/**
 * Whether a product is on sale — one predicate in three forms, spread by every query that reads a
 * product ([ADR-0029](../../docs/adr/0029-a-product-leaves-sale-by-archiving-not-deletion.md) D3,
 * [ADR-0088](../../docs/adr/0088-a-product-is-a-draft-until-it-is-put-on-sale.md), listing-drafts D4).
 *
 * Pure: the repositories spread these, so a query here would be another reader of Product (Invariant 5).
 * `tests/unit/product-visibility.test.ts` records which form every read uses.
 */

import { Prisma, type Product } from "@prisma/client";

/** A product a buyer may see and buy: put on sale and not archived since. */
export const ON_SALE = { putOnSaleAt: { not: null }, archivedAt: null } satisfies Prisma.ProductWhereInput;

/** Everything a buyer ever could have seen, archived included: order history, an order's own lines. */
export const NOT_DRAFT = { putOnSaleAt: { not: null } } satisfies Prisma.ProductWhereInput;

/** Never put on sale: the org's Drafts shelf only. */
export const DRAFTS = { putOnSaleAt: null } satisfies Prisma.ProductWhereInput;

/** `ON_SALE` for raw SQL, against the alias the statement gives "Product". */
export function onSaleSql(alias: string): Prisma.Sql {
  if (!/^[a-z_][a-z0-9_]*$/i.test(alias)) throw new Error(`Not a SQL alias: ${alias}`);
  return Prisma.sql`(${Prisma.raw(`${alias}."putOnSaleAt"`)} IS NOT NULL AND ${Prisma.raw(`${alias}."archivedAt"`)} IS NULL)`;
}

/**
 * A product whose selling organisation is still trading.
 *
 * The org-level counterpart of `ON_SALE`: that one asks about the *product*, this one whether the
 * *shop* was withdrawn — two different acts. Both are spread together by the reads a buyer can reach.
 * Derived from the org row on every read, never copied onto `Product`, so restoring an org needs no
 * backfill (org-withdrawal spec).
 */
export const FROM_ACTIVE_ORG = {
  org: { isActive: true, isBlocked: false },
} satisfies Prisma.ProductWhereInput;

/** Archived only — the org portal's "Archived" shelf. A draft is never archived (`Product_draft_not_archived`). */
export const ARCHIVED = { archivedAt: { not: null } } satisfies Prisma.ProductWhereInput;

/** Which shelf an org is asking about; `all` is everything a buyer ever could have seen (D4). */
export const PRODUCT_SHELVES = ["on_sale", "drafts", "archived", "all"] as const;
export type ProductShelf = (typeof PRODUCT_SHELVES)[number];

/** N−1's name for `on_sale`, accepted for release N only so a page open across the switch gets no 400 (H7). */
export const LEGACY_ON_SALE_SHELF = "available";

/** A shelf from a query string, matched against the closed set, never cast (Invariant 4); N−1's alias falls to the default. */
export function shelfFromQuery(value: string | undefined): ProductShelf {
  return PRODUCT_SHELVES.find((shelf) => shelf === value) ?? "on_sale";
}

export function shelfFilter(shelf: ProductShelf = "on_sale"): Prisma.ProductWhereInput {
  switch (shelf) {
    case "on_sale":
      return ON_SALE;
    case "drafts":
      return DRAFTS;
    case "archived":
      return ARCHIVED;
    case "all":
      return NOT_DRAFT;
  }
}

/**
 * The columns a draft may lack and a product on sale never does (listing-drafts D3, ADR-0088);
 * `Product_on_sale_has_basics` holds them in the database, this holds them in the type.
 */
const ON_SALE_FIELDS = ["name", "slug", "price", "categoryId", "thumbnail", "category"] as const;
type OnSaleField = (typeof ON_SALE_FIELDS)[number];

/** A row, or a selection of one, with every on-sale field it carries made non-null. */
export type OnSale<T> = Omit<T, OnSaleField> & {
  [K in Extract<keyof T, OnSaleField>]-?: NonNullable<T[K]>;
};
export type OnSaleProduct = OnSale<Product>;

/** The row narrowed, or null when one of its selected on-sale fields is missing (a draft). */
export function toOnSale<T extends object>(row: T): OnSale<T> | null {
  for (const field of ON_SALE_FIELDS) {
    if (field in row && (row as Record<string, unknown>)[field] == null) return null;
  }
  return row as OnSale<T>;
}

/** A single-product read: a row that does not narrow is a defect, not a missing product. */
export function mustBeOnSale<T extends object & { id?: string }>(row: T): OnSale<T> {
  const narrowed = toOnSale(row);
  if (!narrowed) throw new Error(`Product ${row.id ?? "?"} read as on sale but is a draft`);
  return narrowed;
}

/** A read that meets drafts on purpose and refuses them (listing-drafts D6): dropped without a log. */
export function onlyOnSale<T extends object>(rows: T[]): OnSale<T>[] {
  return rows.flatMap((row) => {
    const narrowed = toOnSale(row);
    return narrowed ? [narrowed] : [];
  });
}

/** A list read keeps what narrows and logs the rest, so one missed draft is a missing line, not a 500 (D5). */
export function keepOnSale<T extends object & { id?: string }>(rows: T[], where: string): OnSale<T>[] {
  const kept: OnSale<T>[] = [];
  for (const row of rows) {
    const narrowed = toOnSale(row);
    if (narrowed) kept.push(narrowed);
    else console.warn(`[catalog] ${where} dropped a product that is not on sale`, { productId: row.id });
  }
  return kept;
}

/** `keepOnSale` for rows that carry their product as a relation: cart, wishlist lines. */
export function keepLinesOnSale<L extends { product: object & { id?: string } }>(lines: L[], where: string): Array<Omit<L, "product"> & { product: OnSale<L["product"]> }> {
  return lines.flatMap((line) => {
    const product = toOnSale<L["product"]>(line.product);
    if (product) return [{ ...line, product }];
    console.warn(`[catalog] ${where} dropped a line whose product is not on sale`, { productId: line.product.id });
    return [];
  });
}

/** What a card shows of a product that was on sale (a bidding event's); throws on a draft. */
export function onSaleCard(product: { id?: string; slug: string | null; name: string | null; thumbnail: string | null }) {
  const { slug, name, thumbnail } = mustBeOnSale(product);
  return { slug, name, thumbnail };
}
