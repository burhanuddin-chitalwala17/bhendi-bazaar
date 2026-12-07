/**
 * The thread's details panel (inbox-core ux "Details panel"; decisions Q28): the products a chat is tied to,
 * read through catalog, and the buyer's recent paid orders from this shop, read through checkout by number.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("inbox details panel (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let read: typeof import("@server/inbox/inbox-details.service").inboxDetails;
  const stamp = `idt${Date.now().toString(36)}`;
  const orgs: string[] = [];
  const orderIds: string[] = [];
  const productIds: string[] = [];
  let shop = "";
  let other = "";
  let wa = "";
  let categoryId = "";
  let n = 0;

  const product = async (orgId: string, archived = false) => {
    const { id } = await prisma.product.create({
      data: { name: `D ${stamp} ${++n}`, slug: `d-${stamp}-${n}`, description: "fixture", price: 10_000, thumbnail: "https://example.invalid/d.webp", categoryId, orgId, archivedAt: archived ? new Date() : null },
      select: { id: true },
    });
    productIds.push(id);
    return id;
  };
  /** An order with one parcel per shop named, each in its own state. */
  const order = async (productId: string, mobile: string, paid = true, at = new Date(), parcels: Array<[string, string]> = [[shop, "packing"]]) => {
    const { id } = await prisma.order.create({
      data: {
        code: `DT-${stamp}-${++n}`,
        address: { fullName: "Buyer", mobile, addressLine1: "1", city: "Mumbai", state: "MH", pincode: "400003", country: "India" },
        paymentStatus: paid ? "paid" : "pending",
        status: paid ? "confirmed" : "pending_payment",
        paidAt: paid ? at : null,
        createdAt: at,
        items: { create: [{ productId, quantity: 1, unitPrice: 10_000 }] },
        shipments: {
          create: parcels.map(([orgId, status], i) => ({ code: `DT-${stamp}-${n}-SH${i + 1}`, orgId, status, fromPincode: "400003", fromCity: "Mumbai", fromState: "MH", shippingCost: 0 })),
        },
      },
      select: { id: true },
    });
    orderIds.push(id);
    return id;
  };

  /** A buyer writes in on WhatsApp from this number. */
  async function thread(personPhone: string | null, personKey = `p-${randomUUID()}`): Promise<string> {
    const { inboxIntake } = await import("@server/inbox/inbox-intake.service");
    await inboxIntake.messages(
      [
        {
          kind: "inbound-message",
          key: `ev-${randomUUID()}`,
          connectionId: wa,
          platform: "whatsapp",
          occurredAt: new Date(),
          personKey,
          personScopedId: null,
          personName: "Ayesha",
          personHandle: null,
          personPhone,
          messageId: `wamid-${randomUUID()}`,
          messageKind: "text",
          text: "Hello",
          attachments: [],
          replyTo: null,
          buttonPayload: null,
          storyRef: null,
          productRetailerId: null,
          referral: null,
          unsupportedLabel: null,
          coordinates: null,
        },
      ],
      true,
    );
    const c = await prisma.conversation.findFirst({ where: { connectionId: wa, personKey }, select: { id: true } });
    return c!.id;
  }

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ inboxDetails: read } = await import("@server/inbox/inbox-details.service"));
    categoryId = (await ensureFixtures()).categoryId;
    for (const tag of ["a", "b"]) {
      const org = await prisma.org.create({ data: { code: `${stamp}${tag}`.toUpperCase(), handle: `${stamp}${tag}`, name: "Details shop", email: `${stamp}${tag}@example.invalid` }, select: { id: true } });
      orgs.push(org.id);
    }
    [shop, other] = orgs;
    wa = (await prisma.channelConnection.create({ data: { orgId: shop, channel: "whatsapp", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `WA-${stamp}` }, select: { id: true } })).id;
  });

  afterAll(async () => {
    await prisma.checkoutLink.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.channelConnection.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.orgDataKey.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.org.deleteMany({ where: { id: { in: orgs } } });
  });

  it("lists the chat's products in the order named, an archived one marked, another shop's never", async () => {
    const kurta = await product(shop);
    const old = await product(shop, true);
    const theirs = await product(other);
    const conversationId = await thread("+919811100001");
    await prisma.conversation.update({
      where: { id: conversationId },
      data: { productContext: { productIds: [old, theirs, kurta], source: "catalogue_item", at: new Date().toISOString() } },
    });
    const { products } = await read.of(shop, conversationId);
    expect(products.map((p) => [p.id, p.archived])).toEqual([
      [old, true],
      [kurta, false],
    ]);
  });

  it("lists the buyer's recent paid orders from this shop, matched by number however the address spelled it", async () => {
    const mine = await product(shop);
    const theirs = await product(other);
    const e164 = await order(mine, "+919822200002", true, new Date(Date.now() - 2 * 86_400_000));
    const national = await order(mine, "9822200002", true, new Date(Date.now() - 86_400_000));
    await order(mine, "+919822200002", false); // not paid
    await order(theirs, "+919822200002", true, new Date(), [[other, "packing"]]); // another shop's
    await order(mine, "+919822200099"); // someone else
    // WhatsApp gives the number without its +.
    const conversationId = await thread("919822200002");
    const { orders, products } = await read.of(shop, conversationId);
    expect(orders.map((o) => o.id)).toEqual([national, e164]);
    expect(orders[0]).toMatchObject({ status: "confirmed" });
    expect(products).toEqual([]);
  });

  it("an order split across shops shows this shop's own parcels' state, not the whole order's", async () => {
    const mine = await product(shop);
    const split = await order(mine, "+919833300003", true, new Date(), [
      [shop, "delivered"],
      [other, "packing"],
    ]);
    await prisma.order.update({ where: { id: split }, data: { status: "confirmed" } });
    const { orders } = await read.of(shop, await thread("+919833300003"));
    expect(orders).toEqual([expect.objectContaining({ id: split, status: "delivered" })]);
  });

  /** A contact of `orgId`'s, opted in on WhatsApp at `at`, then stopped at `stopAt` when given. */
  async function contact(orgId: string, keys: { phoneE164?: string; bsuid?: string }, at: Date | null, stopAt?: Date): Promise<string> {
    const { id } = await prisma.contact.create({ data: { orgId, ...keys, source: "CHAT" }, select: { id: true } });
    const { audienceService } = await import("@server/audience/audience.service");
    const input = { sender: orgId, contactId: id, channel: "WHATSAPP" as const, evidence: { fixture: stamp } };
    if (at) {
      await audienceService.recordOptIn({ ...input, source: "CHECKOUT_BOX" });
      await prisma.consent.update({ where: { contactId_sender_channel: { contactId: id, sender: orgId, channel: "WHATSAPP" } }, data: { since: at } });
    }
    if (stopAt) {
      await audienceService.recordStop({ ...input, source: "CHAT_KEYWORD" });
      await prisma.consent.update({ where: { contactId_sender_channel: { contactId: id, sender: orgId, channel: "WHATSAPP" } }, data: { since: stopAt } });
    }
    return id;
  }

  it("says the buyer agreed to offers on WhatsApp, and since when (inbox-whatsapp journey 5; Q30)", async () => {
    const agreed = new Date("2026-11-22T06:00:00Z");
    await contact(shop, { phoneE164: "+919844400004" }, agreed);
    expect((await read.of(shop, await thread("+919844400004"))).consent).toEqual({ state: "OPTED_IN", since: agreed.toISOString() });
  });

  it("says a buyer asked to stop, and when; a contact found by its WhatsApp id first", async () => {
    const stopped = new Date("2026-11-24T15:42:00Z");
    const bsuid = `IN.${randomUUID()}`;
    await contact(shop, { bsuid }, new Date("2026-11-01T00:00:00Z"), stopped);
    await contact(shop, { phoneE164: "+919855500005" }, new Date("2026-11-02T00:00:00Z"));
    expect((await read.of(shop, await thread("+919855500005", bsuid))).consent).toEqual({ state: "STOPPED", since: stopped.toISOString() });
  });

  it("is Not yet with no contact, or only another shop's, and says nothing on a thread that sends no template", async () => {
    await contact(other, { phoneE164: "+919866600006" }, new Date());
    const conversationId = await thread("+919866600006");
    expect((await read.of(shop, conversationId)).consent).toEqual({ state: null, since: null });
    await prisma.conversation.update({ where: { id: conversationId }, data: { platform: "instagram" } });
    expect((await read.of(shop, conversationId)).consent).toBeNull();
  });

  /** A message in the chat: the buyer's WhatsApp cart, or an automatic reply sent under its caller's key. */
  async function message(conversationId: string, what: { cart: true } | { automaticKey: string }): Promise<string> {
    const id = randomUUID();
    const cart = "cart" in what;
    await prisma.message.create({
      data: {
        id,
        conversationId,
        orgId: shop,
        direction: cart ? "IN" : "OUT",
        author: cart ? "PERSON" : "AUTOMATIC",
        kind: cart ? "CART" : "TEXT",
        state: cart ? null : "SENT",
        dedupeKey: cart ? `cart-${id}` : `${shop}:automatic:${what.automaticKey}`,
        sentAt: new Date(),
      },
    });
    return id;
  }
  /** A checkout link of `orgId`'s, made for `sourceRef`, that became `orderId`. */
  const link = (orgId: string, source: "INBOX_ORDER" | "AUTOMATIC", sourceRef: string, orderId: string | null) =>
    prisma.checkoutLink.create({
      data: { token: randomUUID(), orgId, items: [], source, sourceRef, displayPricesPaise: {}, expiresAt: new Date(Date.now() + 86_400_000), orderId },
    });
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000);

  it("an Instagram chat lists the paid orders its checkout links became, each marked as from a link (Q31)", async () => {
    const mine = await product(shop);
    const theirs = await product(other);
    const conversationId = await thread(null);
    await prisma.conversation.update({ where: { id: conversationId }, data: { platform: "instagram" } });
    const elsewhere = await thread(null);

    const cart = await message(conversationId, { cart: true });
    const answerKey = `${conversationId}:in-1:product`;
    await message(conversationId, { automaticKey: answerKey });
    const commentKey = `comment:${randomUUID()}`;
    await message(conversationId, { automaticKey: commentKey });
    const elsewhereKey = `${elsewhere}:in-2:product`;
    await message(elsewhere, { automaticKey: elsewhereKey });

    const fromCart = await order(mine, "+919870000001", true, ago(3));
    const fromAnswer = await order(mine, "+919870000002", true, ago(2));
    const fromComment = await order(mine, "+919870000003", true, ago(1));
    await link(shop, "INBOX_ORDER", cart, fromCart);
    await link(shop, "AUTOMATIC", answerKey, fromAnswer);
    await link(shop, "AUTOMATIC", commentKey, fromComment);
    await link(shop, "AUTOMATIC", commentKey, await order(mine, "+919870000004", false)); // not paid
    await link(shop, "AUTOMATIC", commentKey, null); // never became one
    await link(shop, "AUTOMATIC", elsewhereKey, await order(mine, "+919870000005")); // another chat's
    await link(shop, "INBOX_ORDER", answerKey, await order(mine, "+919870000006")); // the key under another source
    await link(other, "AUTOMATIC", commentKey, await order(theirs, "+919870000007", true, new Date(), [[other, "packing"]])); // another shop's

    const { orders } = await read.of(shop, conversationId);
    expect(orders.map((o) => [o.id, o.fromLink])).toEqual([
      [fromComment, true],
      [fromAnswer, true],
      [fromCart, true],
    ]);
  });

  it("a WhatsApp chat adds its links' orders to the number's, once each; only another number's is from a link (Q31)", async () => {
    const mine = await product(shop);
    const conversationId = await thread("+919871100001");
    const byNumber = await order(mine, "+919871100001", true, ago(3));
    const both = await order(mine, "9871100001", true, ago(2));
    const forwarded = await order(mine, "+919871199999", true, ago(1));
    const cart = await message(conversationId, { cart: true });
    await link(shop, "INBOX_ORDER", cart, both);
    await link(shop, "INBOX_ORDER", cart, forwarded);
    const { orders } = await read.of(shop, conversationId);
    expect(orders.map((o) => [o.id, o.fromLink])).toEqual([
      [forwarded, true],
      [both, false],
      [byNumber, false],
    ]);
  });

  it("a chat with no number and no links has no orders, and another shop cannot read the panel", async () => {
    const conversationId = await thread(null);
    expect((await read.of(shop, conversationId)).orders).toEqual([]);
    await expect(read.of(other, conversationId)).rejects.toMatchObject({ status: 404 });
  });
});
