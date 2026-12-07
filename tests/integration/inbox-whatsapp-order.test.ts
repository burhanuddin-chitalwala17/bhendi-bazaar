/**
 * A buyer's cart in a WhatsApp thread against a real database (social-selling/inbox-whatsapp unit 3): the
 * order card prices it by us today, never by the cart; what is out of stock or no longer sold is left out
 * of the link; Send checkout link sends the link as the member's held reply. Nothing leaves.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import type { SocialFact } from "@server/shared/social-events/facts";

const RUN = Date.now();
const HOUR = 3_600_000;

describe.skipIf(!isDisposableDb)("an order card from a WhatsApp cart (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let orders: typeof import("@server/inbox/inbox-order.service").inboxOrders;
  let orgId = "";
  let otherOrgId = "";
  let wa = "";
  let memberId = "";
  let addressId = "";
  const products: Record<"kurta" | "dupatta" | "shawl", string> = { kurta: "", dupatta: "", shawl: "" };
  let n = 0;

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_APP_URL ??= "http://localhost:3000";
    ({ prisma } = await import("@server/shared/prisma"));
    ({ inboxOrders: orders } = await import("@server/inbox/inbox-order.service"));
    await import("@server/inbox/inbox.sinks");
    const fx = await ensureFixtures();
    orgId = (await prisma.org.create({ data: { code: `IWO-${RUN}`, handle: `iwo${RUN}`, name: "Noor Boutique", email: `iwo-${RUN}@example.invalid` }, select: { id: true } })).id;
    otherOrgId = (await prisma.org.create({ data: { code: `IWX-${RUN}`, handle: `iwx${RUN}`, name: "Other", email: `iwx-${RUN}@example.invalid` }, select: { id: true } })).id;
    addressId = (await prisma.address.create({ data: { addressLine1: "1 Bhendi Bazaar", city: "Mumbai", state: "Maharashtra", pincode: "400003" }, select: { id: true } })).id;
    const location = (await prisma.orgAddress.create({ data: { orgId, addressId, name: "Shop", contactName: "", contactPhone: "" }, select: { id: true } })).id;
    wa = (
      await prisma.channelConnection.create({
        data: { orgId, channel: "whatsapp", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `WABA-O-${RUN}`, externalPhoneId: `PNO-${RUN}` },
        select: { id: true },
      })
    ).id;
    memberId = (await prisma.user.create({ data: { email: `iwo-member-${RUN}@example.invalid`, name: "Farida" }, select: { id: true } })).id;
    const make = async (name: string, price: number, stock: number) =>
      (
        await prisma.product.create({
          data: {
            name: `iwo-${name}-${RUN}`, slug: `iwo-${name}-${RUN}`, description: "fixture", price, thumbnail: "https://example.invalid/x.webp",
            weight: 0.5, categoryId: fx.categoryId, orgId, stockLocations: { create: { orgAddressId: location, quantity: stock } },
          },
          select: { id: true },
        })
      ).id;
    products.kurta = await make("kurta", 129_900, 5);
    products.dupatta = await make("dupatta", 49_900, 0);
    products.shawl = await make("shawl", 99_900, 3);
    await prisma.catalogueItem.createMany({
      data: [
        { connectionId: wa, productId: products.kurta, retailerId: "SKU-K", state: "SENT" },
        { connectionId: wa, productId: products.dupatta, retailerId: "SKU-D", state: "SENT" },
        { connectionId: wa, productId: products.shawl, retailerId: "SKU-S", state: "SENT" },
      ],
    });
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = $1`, orgId);
    await prisma.checkoutLink.deleteMany({ where: { orgId } });
    await prisma.conversation.deleteMany({ where: { orgId } });
    await prisma.channelConnection.deleteMany({ where: { orgId } });
    await prisma.product.deleteMany({ where: { orgId } });
    await prisma.orgAddress.deleteMany({ where: { orgId } });
    await prisma.address.deleteMany({ where: { id: addressId } });
    await prisma.orgDataKey.deleteMany({ where: { orgId: { in: [orgId, otherOrgId] } } });
    await prisma.org.deleteMany({ where: { id: { in: [orgId, otherOrgId] } } });
    await prisma.user.deleteMany({ where: { id: memberId } });
  });

  /** A cart from a new buyer, `hoursAgo` back; the cart's own prices never reach us (ADR-0002). */
  async function cart(items: Array<{ retailerId: string; quantity: number }>, hoursAgo = 1): Promise<string> {
    const { sinksFor } = await import("@server/shared/social-events/sinks");
    const digits = `9197${String(RUN).slice(-6)}${String(++n).padStart(2, "0")}`;
    const fact: SocialFact = {
      kind: "cart-order", key: `iwo-${RUN}-${n}`, connectionId: wa, platform: "whatsapp", occurredAt: new Date(Date.now() - hoursAgo * HOUR),
      personKey: `+${digits}`, personScopedId: null, personName: "Ayesha", personHandle: null, personPhone: `+${digits}`,
      messageId: `wamid.cart-${RUN}-${n}`, catalogueId: "CAT-1", note: null, items,
    };
    for (const sink of sinksFor(fact.kind).filter((s) => s.name.startsWith("inbox."))) await sink.handle([fact] as never);
    const row = await prisma.message.findFirst({ where: { orgId, platformMessageId: fact.messageId }, select: { id: true } });
    expect(row).not.toBeNull();
    return row!.id;
  }

  it("prices a cart at our prices today, with what is in stock (spec A4, A5)", async () => {
    await prisma.product.update({ where: { id: products.kurta }, data: { price: 119_900 } });
    const id = await cart([{ retailerId: "SKU-K", quantity: 2 }, { retailerId: "SKU-D", quantity: 1 }, { retailerId: "SKU-S", quantity: 1 }, { retailerId: "SKU-GONE", quantity: 1 }]);
    const card = await orders.card(orgId, id);
    expect(card.lines.map((l) => [l.productId, l.quantity, l.unitPaise, l.state])).toEqual([
      [products.kurta, 2, 119_900, "in_stock"],
      [products.dupatta, 1, 49_900, "out_of_stock"],
      [products.shawl, 1, 99_900, "in_stock"],
      [null, 1, null, "gone"],
    ]);
    expect(card.totalPaise).toBe(2 * 119_900 + 99_900);
    expect(card.inStock).toBe(2);
    expect(card.windowOpen).toBe(true);
    expect(card.linkSentAt).toBeNull();
  });

  it("sends a link holding only the in-stock items, as the member's held reply (spec A4, A5)", async () => {
    const id = await cart([{ retailerId: "SKU-K", quantity: 1 }, { retailerId: "SKU-D", quantity: 1 }, { retailerId: "SKU-S", quantity: 2 }]);
    const sent = await orders.sendLink(orgId, memberId, id, randomUUID());
    expect(sent.state).toBe("HELD");
    const link = await prisma.checkoutLink.findFirstOrThrow({ where: { orgId, sourceRef: id } });
    expect(link.source).toBe("INBOX_ORDER");
    expect(link.items).toEqual([{ productId: products.kurta, quantity: 1 }, { productId: products.shawl, quantity: 2 }]);
    const reply = await prisma.message.findFirstOrThrow({ where: { orgId, direction: "OUT", author: "MEMBER", conversationId: (await prisma.message.findUniqueOrThrow({ where: { id } })).conversationId } });
    expect(reply.state).toBe("HELD");
    const card = await orders.card(orgId, id);
    expect(card.linkSentAt).toBe(link.createdAt.toISOString());
  });

  it("refuses a cart with nothing in stock, and makes no link", async () => {
    const id = await cart([{ retailerId: "SKU-D", quantity: 1 }]);
    expect((await orders.card(orgId, id)).inStock).toBe(0);
    await expect(orders.sendLink(orgId, memberId, id, randomUUID())).rejects.toThrow("Nothing in this cart is in stock now.");
    expect(await prisma.checkoutLink.count({ where: { orgId, sourceRef: id } })).toBe(0);
  });

  it("after the 24 hours a plain link cannot go: the card says so (ux Window closed)", async () => {
    const id = await cart([{ retailerId: "SKU-K", quantity: 1 }], 30);
    expect((await orders.card(orgId, id)).windowOpen).toBe(false);
    await expect(orders.sendLink(orgId, memberId, id, randomUUID())).rejects.toThrow("Free replies ended");
    expect(await prisma.checkoutLink.count({ where: { orgId, sourceRef: id } })).toBe(0);
  });

  it("another shop cannot read the card or send its link", async () => {
    const id = await cart([{ retailerId: "SKU-K", quantity: 1 }]);
    await expect(orders.card(otherOrgId, id)).rejects.toThrow("This message isn't a cart.");
    await expect(orders.sendLink(otherOrgId, memberId, id, randomUUID())).rejects.toThrow("This message isn't a cart.");
  });
});
