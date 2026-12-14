/**
 * Whether a product is available to buy — one definition, spread by every query that answers
 * to a buyer ([ADR-0029](../../docs/adr/0029-a-product-leaves-sale-by-archiving-not-deletion.md) decision 3).
 *
 * Pure, and deliberately free of Prisma: the fragments are spread by the repositories,
 * so a query here would be a third module reading the Product aggregate (Invariant 5).
 * The enforcement that uses them lives in `product.sale-gate.ts`, and the census in
 * `tests/unit/product-visibility.test.ts` records which reads spread them and which
 * deliberately do not.
 */

import type { Prisma, Product } from "@prisma/client";

/** A product a buyer may see and buy. */
export const AVAILABLE = { archivedAt: null } satisfies Prisma.ProductWhereInput;

/**
 * A product whose selling organisation is still trading.
 *
 * The org-level counterpart of `AVAILABLE`: that one asks whether the *product* was
 * archived, this one whether the *shop* was withdrawn — two different acts, which is
 * why they read as two different words. Both are spread together by the reads a
 * buyer can reach — an active org's archived product and a withdrawn org's live product
 * are equally unbuyable, and neither is expressed by the other.
 *
 * Derived from the org row on every read, never copied onto `Product`: withdrawing an
 * organisation writes nothing to its catalogue, so restoring it needs no backfill.
 * `Org.isActive` is the platform's one withdrawal switch — see the org-withdrawal spec.
 */
export const FROM_ACTIVE_ORG = {
  org: { isActive: true, isBlocked: false },
} satisfies Prisma.ProductWhereInput;

/** Archived only — the org portal's "Archived" filter. */
export const ARCHIVED = { archivedAt: { not: null } } satisfies Prisma.ProductWhereInput;

/** Which shelf an org is asking about. `all` spreads nothing. */
export const PRODUCT_SHELVES = ["available", "archived", "all"] as const;
export type ProductShelf = (typeof PRODUCT_SHELVES)[number];

export function shelfFilter(shelf: ProductShelf = "available"): Prisma.ProductWhereInput {
  switch (shelf) {
    case "available":
      return AVAILABLE;
    case "archived":
      return ARCHIVED;
    case "all":
      return {};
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
