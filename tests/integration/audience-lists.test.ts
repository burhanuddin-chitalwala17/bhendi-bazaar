/**
 * social-selling/audience unit 3 against a real schema: lists by filter and by picking, counted and read
 * for campaigns only through their members opted in on WhatsApp now (R5, A4, A7, D4, Q17, Q21).
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("audience lists (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let lists: typeof import("@server/audience/contact-list.service").contactListService;
  let NotFoundError: typeof import("@server/shared/domain-error").NotFoundError;

  const stamp = `al${Date.now().toString(36)}`;
  let shop: string;
  let other: string;
  let abayas: string;
  let scarves: string;
  let n = 0;
  const phone = () => `+9196${String(Date.now()).slice(-6)}${String(++n).padStart(2, "0")}`;
  const orderIds: string[] = [];
  const productIds: string[] = [];
  const userIds: string[] = [];

  const contact = async (orgId: string, name: string, opted: boolean, extra: { phoneE164?: string; email?: string } = {}) => {
    const row = await prisma.contact.create({ data: { orgId, name, phoneE164: extra.phoneE164 ?? phone(), email: extra.email, source: "ORDER" }, select: { id: true, phoneE164: true } });
    if (opted) await audience.recordOptIn({ sender: orgId, contactId: row.id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `${stamp}-${++n}` } });
    return row;
  };
  const product = async (categoryId: string) => {
    const { id } = await prisma.product.create({
      data: { name: `L ${stamp} ${++n}`, slug: `l-${stamp}-${n}`, description: "fixture", price: 10_000, thumbnail: "https://example.invalid/l.webp", categoryId, orgId: shop },
      select: { id: true },
    });
    productIds.push(id);
    return id;
  };
  const paidOrder = async (productId: string, mobile: string, paidAt: Date) => {
    const { id } = await prisma.order.create({
      data: {
        code: `AL-${stamp}-${++n}`,
        address: { fullName: "Buyer", mobile: mobile.replace("+91", ""), addressLine1: "1", city: "Mumbai", state: "MH", pincode: "400003", country: "India" },
        paymentStatus: "paid",
        status: "processing",
        paidAt,
        items: { create: [{ productId, quantity: 1, unitPrice: 10_000 }] },
      },
      select: { id: true },
    });
    orderIds.push(id);
  };

  // Ayesha bought an abaya last week, opted in. Bilal bought an abaya last year, opted in. Chand bought a
  // scarf, not yet. Dana wishlisted, opted in (by email). Esa opted in, bought nothing.
  let ayesha: { id: string }, bilal: { id: string }, chand: { id: string }, dana: { id: string }, esa: { id: string };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    ({ contactListService: lists } = await import("@server/audience/contact-list.service"));
    ({ NotFoundError } = await import("@server/shared/domain-error"));
    const fixtures = await ensureFixtures();
    other = fixtures.otherOrgId;
    abayas = fixtures.categoryId;
    shop = (await prisma.org.create({ data: { code: stamp.toUpperCase(), handle: stamp, name: "Lists Shop", email: `${stamp}@example.invalid` }, select: { id: true } })).id;
    scarves = (await prisma.category.create({ data: { slug: `scarves-${stamp}`, name: "Scarves", description: "fixture", heroImage: "https://example.invalid/s.webp" }, select: { id: true } })).id;

    const abaya = await product(abayas);
    const scarf = await product(scarves);
    const now = Date.now();
    ayesha = await contact(shop, "Ayesha", true);
    bilal = await contact(shop, "Bilal", true);
    chand = await contact(shop, "Chand", false);
    const danaEmail = `dana-${stamp}@example.invalid`;
    dana = await contact(shop, "Dana", true, { email: danaEmail.toUpperCase() });
    esa = await contact(shop, "Esa", true);
    const phones = await prisma.contact.findMany({ where: { id: { in: [ayesha.id, bilal.id, chand.id] } }, select: { id: true, phoneE164: true } });
    const phoneOf = (id: string) => phones.find((p) => p.id === id)!.phoneE164!;
    await paidOrder(abaya, phoneOf(ayesha.id), new Date(now - 7 * 86_400_000));
    await paidOrder(abaya, phoneOf(bilal.id), new Date(now - 400 * 86_400_000));
    await paidOrder(scarf, phoneOf(chand.id), new Date(now - 2 * 86_400_000));
    const user = await prisma.user.create({ data: { email: danaEmail, name: "Dana" }, select: { id: true } });
    userIds.push(user.id);
    await prisma.wishlist.create({ data: { userId: user.id, items: { create: [{ productId: abaya }] } } });
  });

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.category.deleteMany({ where: { id: scarves } });
    await prisma.contact.deleteMany({ where: { orgId: other, name: { startsWith: stamp } } });
    await prisma.org.delete({ where: { id: shop } });
  });

  const none = { categoryIds: [] as string[], wishlisted: false, orderedWithinDays: null, importId: null };

  it("a filter list counts only its members opted in on WhatsApp, and conditions combine with AND (spec A4, Q17)", async () => {
    expect(await lists.countFilter(shop, { ...none, categoryIds: [abayas] })).toBe(2);
    // Chand bought a scarf but is Not yet: never counted.
    expect(await lists.countFilter(shop, { ...none, categoryIds: [scarves] })).toBe(0);
    expect(await lists.countFilter(shop, { ...none, orderedWithinDays: 30 })).toBe(1);
    expect(await lists.countFilter(shop, { ...none, categoryIds: [abayas], orderedWithinDays: 30 })).toBe(1);
    expect(await lists.countFilter(shop, none)).toBe(4);
  });

  it("'Wishlisted, last 30 days'-style lists match a saver by email, and the saved list reads live for campaigns (spec A4)", async () => {
    expect(await lists.countFilter(shop, { ...none, wishlisted: true })).toBe(1);
    const { id, optedIn } = await lists.createFilter(shop, "Wishlisted", { ...none, wishlisted: true });
    expect(optedIn).toBe(1);
    expect(await lists.listMembersMayReceive(shop, id)).toEqual([dana.id]);
    // Counted Monday, sent Friday: a STOP in between leaves the list (hazard; Q17).
    await audience.recordStop({ sender: shop, contactId: dana.id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `${stamp}-${++n}` } });
    expect(await lists.listMembersMayReceive(shop, id)).toEqual([]);
    const saved = (await lists.lists(shop)).find((l) => l.id === id)!;
    expect(saved).toMatchObject({ name: "Wishlisted", kind: "FILTER", optedIn: 0, picked: null });
  });

  it("ticking contacts and New list from these makes a list counting its opted-in members (spec A7, Q21)", async () => {
    const created = await lists.createPicked(shop, "Picked", { contactIds: [ayesha.id, chand.id, esa.id] });
    expect(created).toMatchObject({ optedIn: 2, picked: 3 });
    expect(new Set(await lists.listMembersMayReceive(shop, created.id))).toEqual(new Set([ayesha.id, esa.id]));
    expect(await lists.addToList(shop, created.id, { contactIds: [bilal.id, ayesha.id] })).toEqual({ optedIn: 3, picked: 4 });
  });

  it("picks only the shop's own contacts, and adds only to its own picked list (R1)", async () => {
    const theirs = await prisma.contact.create({ data: { orgId: other, name: `${stamp} theirs`, phoneE164: phone(), source: "ORDER" }, select: { id: true } });
    const created = await lists.createPicked(shop, "Guarded", { contactIds: [theirs.id, ayesha.id] });
    expect(created.picked).toBe(1);
    expect(await prisma.contactListMember.findMany({ where: { listId: created.id }, select: { contactId: true } })).toEqual([{ contactId: ayesha.id }]);
    const filterList = await lists.createFilter(shop, "Filter", none);
    await expect(lists.addToList(shop, filterList.id, { contactIds: [esa.id] })).rejects.toBeInstanceOf(NotFoundError);
    await expect(lists.addToList(other, created.id, { contactIds: [theirs.id] })).rejects.toBeInstanceOf(NotFoundError);
    await expect(lists.listMembersMayReceive(other, created.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("'all matching' is resolved on the server from the page's chip and search (D4)", async () => {
    const created = await lists.createPicked(shop, "All not yet", { chip: "not-yet" });
    expect(created).toMatchObject({ picked: 1, optedIn: 0 });
    const searched = await lists.createPicked(shop, "Search", { chip: "all", q: "ayesha" });
    expect(searched).toMatchObject({ picked: 1, optedIn: 1 });
  });
});
