/**
 * Admin Cart Repository
 * Handles database operations for abandoned cart tracking
 */

import { prisma } from "@server/shared/prisma";
import { keepLinesOnSale } from "@server/catalog/product.visibility";
import { loadPriceContext, resolveProductPrice } from "@server/promotions/price-context";
import type {
  AbandonedCart,
  AbandonedCartFilters,
} from "@server/cart/admin.cart.types";

/** What an abandoned line is worth today, offers included (ADR-0018). */
const offerPriceOf = (
  product: { id: string; price: number; orgId: string; categoryId: string },
  context: Awaited<ReturnType<typeof loadPriceContext>>
): number | undefined => {
  const { pricePaise, offerPricePaise } = resolveProductPrice(product, context);
  return offerPricePaise < pricePaise ? offerPricePaise : undefined;
};

export class AdminCartRepository {
  /**
   * Get abandoned carts with filters
   */
  async getAbandonedCarts(filters: AbandonedCartFilters) {
    const {
      minValue = 0,
      minDays = 1,
      page = 1,
      limit = 20,
      sortBy = "updatedAt",
      sortOrder = "desc",
    } = filters;

    const skip = (page - 1) * limit;

    // Calculate date threshold
    const dateThreshold = new Date();
    dateThreshold.setDate(dateThreshold.getDate() - minDays);

    const carts = await prisma.cart.findMany({
      relationLoadStrategy: "join",
      where: {
        updatedAt: {
          lte: dateThreshold,
        },
      },
      skip,
      take: limit,
      orderBy: { [sortBy]: sortOrder },
      include: {
        user: {
          select: {
            name: true,
            email: true,
          },
        },
        items: {
          orderBy: { id: "asc" as const },
          include: {
            product: {
              select: { id: true, name: true, slug: true, thumbnail: true, price: true, orgId: true, categoryId: true },
            },
          },
        },
      },
    });

    // Lines are rows since order-and-cart-lines; value is the product's price
    // today — what recovering the cart would actually be worth.
    const context = await loadPriceContext();

    const abandonedCarts: AbandonedCart[] = carts
      .map((cart) => {
        // A draft in a cart is worth nothing to recover (listing-drafts D5).
        const items = keepLinesOnSale(cart.items, "abandoned carts").map((line) => {
          const price = line.product.price;
          const salePrice = offerPriceOf(line.product, context);
          return {
            productId: line.productId,
            productName: line.product.name,
            productSlug: line.product.slug,
            thumbnail: line.product.thumbnail,
            price,
            salePrice,
            // Decided once, here, so the total below and anything rendering a line agree.
            effectivePrice: salePrice && salePrice > 0 && salePrice < price ? salePrice : price,
            quantity: line.quantity,
            size: line.size ?? undefined,
            color: line.color ?? undefined,
          };
        });
        const itemsCount = items.length;
        const totalValue = items.reduce(
          (sum, item) => sum + item.effectivePrice * item.quantity,
          0
        );

        const daysSinceUpdate = Math.floor(
          (Date.now() - cart.updatedAt.getTime()) / (1000 * 60 * 60 * 24)
        );

        return {
          id: cart.id,
          userId: cart.userId,
          userName: cart.user.name,
          userEmail: cart.user.email,
          items,
          itemsCount,
          totalValue,
          createdAt: cart.createdAt,
          updatedAt: cart.updatedAt,
          daysSinceUpdate,
        };
      })
      .filter((cart) => cart.totalValue >= minValue);

    const totalValue = abandonedCarts.reduce(
      (sum, cart) => sum + cart.totalValue,
      0
    );

    return {
      carts: abandonedCarts,
      total: abandonedCarts.length,
      totalValue,
    };
  }
}

export const adminCartRepository = new AdminCartRepository();


