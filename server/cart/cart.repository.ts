import type { Prisma } from "@prisma/client";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { CART_LEFT_AFTER_MS, cartLeftSpec } from "@server/shared/jobs/demand-alerts.job";
import { prisma } from "@server/shared/prisma";
import type {
  CartItem,
  CartLineInput,
  ServerCart,
} from "@server/cart/cart.types";
import { ConflictError } from "@server/shared/domain-error";
import {
  loadPriceContext,
  resolveProductPrice,
  EMPTY_PRICE_CONTEXT,
  type PriceContext,
} from "@server/promotions/price-context";

/**
 * Cart repository — the only place `prisma.cart` / `prisma.cartItem` are touched
 * (ADR-0003). Lines are rows since order-and-cart-lines: a write persists only the
 * buyer's choice; a read derives display fields and prices from the product join.
 */

const CART_INCLUDE = {
  items: {
    include: {
      product: {
        include: {
          stockLocations: {
            where: { orgAddress: { isActive: true } },
            select: {
              quantity: true,
              orgAddress: {
                select: { address: { select: { pincode: true } } },
              },
            },
          },
          org: { select: { id: true, name: true, code: true, handle: true } },
        },
      },
    },
  },
} as const;

interface CartLineRow {
  id: string;
  quantity: number;
  size: string | null;
  color: string | null;
  fromLinkId?: string | null;
  product: {
    id: string;
    slug: string;
    name: string;
    thumbnail: string;
    price: number;
    orgId: string;
    categoryId: string;
    weight: number | null;
    stockLocations: Array<{
      quantity: number;
      orgAddress: { address: { pincode: string } };
    }>;
    org: CartItem["org"];
  };
}

/**
 * Exported for tests: the stored choice plus everything the product row answers for.
 *
 * The cart is a display surface, so its prices come from the same resolver the
 * product page and checkout use (ADR-0018) — a cart showing a price offers have
 * already moved is the divergence that ADR in one line exists to prevent. The context
 * defaults to empty so a caller that genuinely has no offer set still gets list
 * prices rather than a database read it did not ask for.
 */
export function toWireCartItem(
  row: CartLineRow,
  context: PriceContext = EMPTY_PRICE_CONTEXT,
): CartItem {
  const { pricePaise, offerPricePaise } = resolveProductPrice(
    {
      id: row.product.id,
      price: row.product.price,
      orgId: row.product.orgId,
      categoryId: row.product.categoryId,
    },
    context,
  );
  return {
    id: row.id,
    productId: row.product.id,
    productSlug: row.product.slug,
    productName: row.product.name,
    thumbnail: row.product.thumbnail,
    price: row.product.price,
    salePrice: offerPricePaise < pricePaise ? offerPricePaise : undefined,
    quantity: row.quantity,
    size: row.size ?? undefined,
    color: row.color ?? undefined,
    weight: row.product.weight ?? 0,
    // Indicative origin only — allocation picks the real one at checkout.
    shippingFromPincode:
      [...row.product.stockLocations].sort((a, b) => b.quantity - a.quantity)[0]
        ?.orgAddress.address.pincode || "",
    org: row.product.org,
    ...(row.fromLinkId ? { fromLinkId: row.fromLinkId } : {}),
  };
}

type CartRow = {
  id: string;
  userId: string;
  version: number;
  updatedAt: Date;
  items: CartLineRow[];
};

function toServerCart(cart: CartRow, context: PriceContext): ServerCart {
  return {
    id: cart.id,
    userId: cart.userId,
    items: cart.items.map((item) => toWireCartItem(item, context)),
    version: cart.version,
    updatedAt: cart.updatedAt,
  };
}

/** Whitelist the line fields a write may set — the payload carries more (Invariant 4). */
function toLineRows(lines: CartLineInput[]) {
  return lines.map((line) => ({
    productId: line.productId,
    quantity: line.quantity,
    size: line.size || null,
    color: line.color || null,
    fromLinkId: line.fromLinkId || null,
  }));
}

/** A link line as checkout-links opens it: today's wire line, what is on hand, and whether it is on sale. */
export interface PreviewLine {
  line: CartItem;
  onHand: number;
  onSale: boolean;
}

export class CartRepository {
  async findByUserId(userId: string): Promise<ServerCart | null> {
    try {
      const cart = await prisma.cart.findUnique({
        relationLoadStrategy: "join",
        where: { userId },
        include: CART_INCLUDE,
      });
      return cart ? toServerCart(cart, await loadPriceContext()) : null;
    } catch (error) {
      console.error("[CartRepository] findByUserId failed:", error);
      throw new Error("Failed to fetch cart from database", { cause: error });
    }
  }

  /**
   * Replace the cart's lines, guarded by the optimistic version.
   *
   * Lines whose product has vanished are dropped rather than failing the write —
   * a cart is a wish list, and the product join is what would have priced them.
   */
  async upsert(
    userId: string,
    lines: CartLineInput[],
    expectedVersion?: number,
  ): Promise<ServerCart> {
    const productIds = [...new Set(lines.map((line) => line.productId))];
    const existing = await prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true },
    });
    const known = new Set(existing.map((p) => p.id));
    const rows = toLineRows(lines.filter((line) => known.has(line.productId)));

    await prisma.$transaction(async (tx) => {
      // With a version, the staleness check IS the where clause (ADR-0007) — the
      // previous read-then-compare could pass for two tabs at once, which is the
      // exact silent overwrite the version exists to prevent (inventory-reservation R7).
      if (expectedVersion !== undefined) {
        const updated = await tx.cart.updateMany({
          where: { userId, version: expectedVersion },
          data: { version: { increment: 1 } },
        });
        if (updated.count === 0) {
          const cart = await tx.cart.findUnique({
            where: { userId },
            select: { id: true },
          });
          if (cart) {
            throw new ConflictError(
              "Your cart changed in another tab or on another device. It has been refreshed — please review it.",
            );
          }
          // No cart yet: the version was optimistic about a row that does not exist.
          await tx.cart.create({ data: { userId, version: 1 } });
        }
      } else {
        await tx.cart.upsert({
          where: { userId },
          update: { version: { increment: 1 } },
          create: { userId, version: 1 },
        });
      }

      const cart = await tx.cart.findUniqueOrThrow({
        where: { userId },
        select: { id: true, version: true },
      });
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      if (rows.length > 0) {
        await tx.cartItem.createMany({
          data: rows.map((row) => ({ ...row, cartId: cart.id })),
        });
        // Checked an hour after the last change; any later change or clear moves the version past it (demand-alerts D1).
        await enqueue(tx, cartLeftSpec, { cartId: cart.id, version: cart.version }, { startAfter: new Date(Date.now() + CART_LEFT_AFTER_MS) });
      }
    });

    const saved = await prisma.cart.findUniqueOrThrow({
      relationLoadStrategy: "join",
      where: { userId },
      include: CART_INCLUDE,
    });
    return toServerCart(saved, await loadPriceContext());
  }

  /**
   * Price and check link lines without storing them: the cart lives on the buyer's device
   * (checkout-links decisions Q4). Archived and withdrawn products are read on purpose so they come
   * back by name, not on sale.
   */
  async previewLines(lines: ReadonlyArray<{ productId: string; quantity: number }>, fromLinkId?: string): Promise<PreviewLine[]> {
    if (lines.length === 0) return [];
    const products = await prisma.product.findMany({
      relationLoadStrategy: "join",
      where: { id: { in: lines.map((line) => line.productId) } },
      include: {
        ...CART_INCLUDE.items.include.product.include,
        org: { select: { id: true, name: true, code: true, handle: true, isActive: true, isBlocked: true } },
      },
    });
    const byId = new Map(products.map((product) => [product.id, product]));
    const context = await loadPriceContext();
    return lines.flatMap((line) => {
      const product = byId.get(line.productId);
      if (!product) return [];
      const { isActive, isBlocked, ...org } = product.org;
      return [
        {
          line: toWireCartItem(
            { id: `${fromLinkId ?? "link"}:${product.id}`, quantity: line.quantity, size: null, color: null, fromLinkId, product: { ...product, org } },
            context,
          ),
          onHand: product.stockLocations.reduce((sum, row) => sum + row.quantity, 0),
          onSale: product.archivedAt === null && isActive && !isBlocked,
        },
      ];
    });
  }

  /**
   * Each product's family members, itself included, in the order the product page lists them
   * (checkout-links D6). A product in no family maps to itself alone.
   */
  async familyMembersOf(productIds: readonly string[]): Promise<Map<string, string[]>> {
    if (productIds.length === 0) return new Map();
    const products = await prisma.product.findMany({
      where: { id: { in: [...productIds] } },
      select: { id: true, familyId: true },
    });
    const familyIds = [...new Set(products.flatMap((p) => (p.familyId ? [p.familyId] : [])))];
    const members = familyIds.length
      ? await prisma.product.findMany({
          where: { familyId: { in: familyIds }, archivedAt: null },
          select: { id: true, familyId: true },
          orderBy: { name: "asc" },
        })
      : [];
    return new Map(
      products.map((p) => [p.id, p.familyId ? members.filter((m) => m.familyId === p.familyId).map((m) => m.id) : [p.id]]),
    );
  }

  /** A cart as demand-alerts reads it an hour on: whose, which version, and which shops' products it holds. */
  async leftFacts(cartId: string): Promise<{ userId: string; version: number; orgIds: string[]; unitsByOrg: Record<string, number> } | null> {
    const cart = await prisma.cart.findUnique({
      where: { id: cartId },
      select: { userId: true, version: true, items: { select: { quantity: true, product: { select: { orgId: true } } } } },
    });
    if (!cart) return null;
    const unitsByOrg: Record<string, number> = {};
    for (const i of cart.items) unitsByOrg[i.product.orgId] = (unitsByOrg[i.product.orgId] ?? 0) + i.quantity;
    return { userId: cart.userId, version: cart.version, orgIds: Object.keys(unitsByOrg), unitsByOrg };
  }

  /** Accounts whose cart holds any of the shop's products (demand-alerts D4). */
  async userIdsHoldingFromOrg(orgId: string): Promise<string[]> {
    const rows = await prisma.cart.findMany({ where: { items: { some: { product: { orgId } } } }, select: { userId: true } });
    return rows.map((r) => r.userId);
  }

  /** Empty the cart, bumping the version so other tabs learn about it. */
  async clear(userId: string): Promise<void> {
    try {
      await prisma.$transaction(async (tx) => {
        const cart = await tx.cart.update({
          where: { userId },
          data: { version: { increment: 1 } },
          select: { id: true },
        });
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      });
    } catch (error) {
      console.error("[CartRepository] clear failed:", error);
      throw new Error("Failed to clear cart", { cause: error });
    }
  }

  /**
   * Remove the lines an order bought, inside the order's transaction — nothing else in
   * the cart (seamless-sign-in D12). The version bump makes a stale write from another
   * tab conflict rather than put the bought lines back.
   */
  async removeLinesIn(
    tx: Prisma.TransactionClient,
    userId: string,
    lines: Array<Pick<CartLineInput, "productId" | "size" | "color">>,
  ): Promise<void> {
    const cart = await tx.cart.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!cart || lines.length === 0) return;

    await tx.cartItem.deleteMany({
      where: {
        cartId: cart.id,
        // Stored as null when absent (toLineRows), so an empty variant matches null.
        OR: lines.map((line) => ({
          productId: line.productId,
          size: line.size || null,
          color: line.color || null,
        })),
      },
    });
    await tx.cart.update({
      where: { id: cart.id },
      data: { version: { increment: 1 } },
    });
  }

  /** Delete cart completely — lines cascade with it. */
  async delete(userId: string): Promise<void> {
    try {
      await prisma.cart.delete({ where: { userId } });
    } catch (error) {
      console.error("[CartRepository] delete failed:", error);
      throw new Error("Failed to delete cart", { cause: error });
    }
  }
}

export const cartRepository = new CartRepository();
