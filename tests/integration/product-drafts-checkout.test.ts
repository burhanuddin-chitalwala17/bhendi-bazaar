// Release N of listing-drafts (D5): a draft with every on-sale field and stock is still refused by
// the sale gate, missing to every quote, kept out of a cart and a wishlist, and refused at checkout.
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { CreateOrderWithShipmentsInput } from "@server/checkout/order.types";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { makeDraft } from "../helpers/draft-fixture";

vi.mock("next-auth", () => ({ getServerSession: async () => null }));
vi.mock("@/lib/auth-config", () => ({ authOptions: {} }));

const PREFIX = "drafts-checkout-";
const PHOTO = "https://placehold.co/600x600";

describe.skipIf(!isDisposableDb)("product drafts, the buyer's gates (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const s = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  let onSaleId: string;
  let archivedId: string;
  let draftId: string;
  let userId: string;
  const archivedName = `${PREFIX}archived ${s}`;

  const stocked = (orgAddressId: string) => ({ stockLocations: { create: { orgAddressId, quantity: 20 } } });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    fixtures = await ensureFixtures();
    const base = { description: "Fixture", price: 70_000, weight: 0.5, categoryId: fixtures.categoryId, thumbnail: PHOTO };
    onSaleId = (await prisma.product.create({
      data: { ...base, name: `${PREFIX}on sale ${s}`, slug: `${PREFIX}on-sale-${s}`, orgId: fixtures.orgId, ...stocked(fixtures.orgAddressId) },
      select: { id: true },
    })).id;
    archivedId = (await prisma.product.create({
      data: { ...base, name: archivedName, slug: `${PREFIX}archived-${s}`, orgId: fixtures.orgId, archivedAt: new Date(), ...stocked(fixtures.orgAddressId) },
      select: { id: true },
    })).id;
    // Everything a product on sale has, stock included, save being put on sale.
    draftId = (await makeDraft(fixtures.orgId, {
      ...base, name: `${PREFIX}draft ${s}`, slug: `${PREFIX}draft-${s}`, ...stocked(fixtures.orgAddressId),
    })).id;
    userId = (await prisma.user.create({ data: { email: `${PREFIX}${s}@example.invalid` }, select: { id: true } })).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    if (userId) {
      await prisma.cartItem.deleteMany({ where: { cart: { userId } } });
      await prisma.cart.deleteMany({ where: { userId } });
      await prisma.wishlistItem.deleteMany({ where: { wishlist: { userId } } });
      await prisma.wishlist.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    await prisma.productStock.deleteMany({ where: { product: { name: { startsWith: PREFIX } } } });
    await prisma.product.deleteMany({ where: { name: { startsWith: PREFIX } } });
  });

  it("the sale gate refuses a draft as 'That item', and still names an archived product (spec A2, D5)", async () => {
    const { assertOnSale } = await import("@server/catalog/product.sale-gate");
    const { assertLinesAreSaleable } = await import("@server/checkout/sale-gates");

    await expect(assertOnSale([onSaleId])).resolves.toBeUndefined();
    await expect(assertOnSale([draftId])).rejects.toThrow("That item is no longer available.");
    await expect(assertOnSale([onSaleId, draftId, archivedId])).rejects.toThrow(
      `2 items in your order are no longer available: ${archivedName}.`,
    );
    await expect(
      prisma.$transaction((tx) => assertLinesAreSaleable([onSaleId, draftId], new Date(), tx)),
    ).rejects.toThrow("That item is no longer available.");
  });

  it("every quote path reads a draft as missing, and keeps an archived product for the gate (D5)", async () => {
    const { productService } = await import("@server/catalog/product.service");
    const ids = [onSaleId, archivedId, draftId];
    const idsOf = (rows: Array<{ id: string }>) => rows.map((row) => row.id).sort();
    const expected = [onSaleId, archivedId].sort();

    expect(idsOf(await productService.checkoutFacts(ids))).toEqual(expected);
    expect(idsOf(await productService.listForPricing(ids))).toEqual(expected);
    expect(idsOf((await productService.listForAllocation(ids)).products)).toEqual(expected);
    expect(idsOf((await productService.listForStockCheck(ids)).products)).toEqual(expected);
    expect([...(await productService.lowestListPrices(ids, new Date(0))).keys()].sort()).toEqual(expected);
  });

  it("the offer quote and the stock check answer a draft as unavailable (spec A2)", async () => {
    const quote = await import("@/app/api/checkout/promotions/quote/route");
    const quoted = await quote.POST(new NextRequest("http://localhost/api/checkout/promotions/quote", {
      method: "POST", body: JSON.stringify({ items: [{ productId: draftId, quantity: 1 }] }),
    }));
    expect(quoted.status).toBe(409);

    const check = await import("@/app/api/products/check-stock/route");
    const checked = await check.POST(new NextRequest("http://localhost/api/products/check-stock", {
      method: "POST", body: JSON.stringify({ items: [{ productId: draftId, quantity: 1 }] }),
    }));
    const body = await checked.json();
    expect(body.available).toBe(false);
    expect(body.items[0]).toMatchObject({ productId: draftId, available: false, stock: 0 });
  });

  it("updateCart refuses a draft, syncCart drops one, and a line made by hand is never read (spec A2)", async () => {
    const { cartService } = await import("@server/cart/cart.service");

    await expect(cartService.updateCart(userId, [{ productId: draftId, quantity: 1 }])).rejects.toThrow(
      "That item is no longer available.",
    );
    // An archived line stays in a cart, named unavailable at the stock check (ADR-0029 D6).
    await expect(cartService.updateCart(userId, [{ productId: archivedId, quantity: 1 }])).resolves.toBeDefined();

    const synced = await cartService.syncCart(userId, [
      { productId: onSaleId, quantity: 1 },
      { productId: draftId, quantity: 2 },
    ]);
    expect(synced.items.map((item) => item.productId).sort()).toEqual([onSaleId, archivedId].sort());
    // Dropped before the write, not only hidden by the read.
    expect(await prisma.cartItem.count({ where: { cart: { userId }, productId: draftId } })).toBe(0);

    const cart = await prisma.cart.findUniqueOrThrow({ where: { userId }, select: { id: true } });
    await prisma.cartItem.create({ data: { cartId: cart.id, productId: draftId, quantity: 1 } });
    const read = await cartService.getCart(userId);
    expect(read?.items.map((item) => item.productId)).not.toContain(draftId);
  });

  it("a draft cannot be saved to a wishlist, and a saved row made by hand is never listed (spec A2)", async () => {
    const { wishlistService } = await import("@server/wishlist/wishlist.service");
    const { wishlistRepository } = await import("@server/wishlist/wishlist.repository");

    await expect(wishlistService.addItem(userId, draftId)).rejects.toThrow("no longer available");
    await wishlistService.addItem(userId, onSaleId);
    await wishlistRepository.add(userId, draftId);
    expect((await wishlistRepository.listByUserId(userId)).map((row) => row.productId)).toEqual([onSaleId]);
  });

  it("checkout refuses a cart line made by hand for a draft (spec A2)", async () => {
    const { orderService } = await import("@server/checkout/order.service");
    const input: CreateOrderWithShipmentsInput = {
      address: {
        id: "drafts-checkout", fullName: "Drafts Checkout", mobile: "9000000077", email: `${PREFIX}${s}@example.invalid`,
        addressLine1: "1 Test Lane", city: "Mumbai", state: "Maharashtra", pincode: "400001", country: "India",
      },
      displayedGrandTotal: 70_000,
      shippingGroups: [{
        groupId: fixtures.orgAddressId, orgId: fixtures.orgId, orgName: "Fixture", fromPincode: "400001",
        fromCity: "Mumbai", fromState: "Maharashtra",
        items: [{ productId: draftId, quantity: 1 }],
        selectedRate: { quote: "unused.unused" },
      }],
    };
    await expect(orderService.createOrderWithShipments(input)).rejects.toThrow(/no longer available/);
    expect(await prisma.orderItem.count({ where: { productId: draftId } })).toBe(0);
  });
});
