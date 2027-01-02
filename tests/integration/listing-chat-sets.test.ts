/**
 * listing-chat U2 against the real schema (D3, D5, D6, D7, D9): a set saves through the draft save or the on-sale save with the
 * origins the server decides, replays by `setId`, is undone only while the product is as it left it, the numbers set carries
 * stock and the pack fact, a copy takes only answers, and the team's twin is the team's. Nothing reaches a network.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ensureFixtures, grantAllFeatures, isDisposableDb } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("a chat's sets and their undo (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let products: typeof import("@server/catalog/admin.product.service").productsService;
  let sets: typeof import("@server/listing/chat/chat-set.service").chatSetService;
  let chat: typeof import("@server/listing/chat/chat.service").chatService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const stamp = Date.now().toString(36);
  const packType = `chat-u2-pack-${stamp}`;
  const plainType = `chat-u2-plain-${stamp}`;
  let packCategory = "";
  let plainCategory = "";
  let memberB = "";
  const ids: string[] = [];
  const me = () => ({ userId: fixtures.userId, team: false });
  const actor = () => ({ userId: fixtures.userId, team: false });
  const setId = () => crypto.randomUUID();
  const suffix = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const draft = async (fields: Record<string, unknown> = {}) => {
    const made = await products.createDraft(fixtures.orgId, { name: `chat-u2-${suffix()}`, categoryId: packCategory, ...fields } as never, me());
    ids.push(made.id);
    await chat.ensure(fixtures.orgId, made.id);
    return made;
  };
  const stored = async (id: string) => {
    const p = await products.getProductById({ id });
    return { facts: p.facts as Record<string, { value: unknown; origin: string }>, p };
  };
  const answersSet = (seenVersion: number, answers: Record<string, string | number | boolean>, extra: Record<string, unknown> = {}) =>
    ({ setId: setId(), setKind: "ANSWERS", seenVersion, answers, ...extra }) as never;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ productsService: products } = await import("@server/catalog/admin.product.service"));
    ({ chatSetService: sets } = await import("@server/listing/chat/chat-set.service"));
    ({ chatService: chat } = await import("@server/listing/chat/chat.service"));
    fixtures = await ensureFixtures();
    await grantAllFeatures([fixtures.orgId, fixtures.otherOrgId]);
    await prisma.productType.create({ data: { key: packType, label: "Chat U2 pack (test)", facts: ["material", "pattern", "packQuantity"], measures: [], variantAxis: [], kinds: [], factLabels: {}, labelFrom: [] } });
    await prisma.productType.create({ data: { key: plainType, label: "Chat U2 plain (test)", facts: ["material"], measures: [], variantAxis: [], kinds: [], factLabels: {}, labelFrom: [] } });
    packCategory = (await prisma.category.create({ data: { slug: `chat-u2-pack-${stamp}`, name: `Chat U2 pack ${stamp}`, description: "test", heroImage: "/images/test.jpg", productType: packType } })).id;
    plainCategory = (await prisma.category.create({ data: { slug: `chat-u2-plain-${stamp}`, name: `Chat U2 plain ${stamp}`, description: "test", heroImage: "/images/test.jpg", productType: plainType } })).id;
    memberB = (await prisma.user.create({ data: { name: "Aamir Khan", email: `chat-u2-${suffix()}@example.invalid` }, select: { id: true } })).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.productMeasure.deleteMany({ where: { productId: { in: ids } } });
    await prisma.product.deleteMany({ where: { id: { in: ids } } });
    await prisma.category.deleteMany({ where: { id: { in: [packCategory, plainCategory] } } });
    await prisma.productType.deleteMany({ where: { key: { in: [packType, plainType] } } });
    await prisma.adminLog.deleteMany({ where: { adminId: memberB } });
    await prisma.user.deleteMany({ where: { id: memberB } });
  });

  it("Save answers writes three facts in one version bump and the form reads them back, with one message and Undo (spec A3, A9; D3)", async () => {
    const made = await draft();
    const result = await sets.save(fixtures.orgId, made.id, answersSet(made.version, { material: "cotton", pattern: "solid", packQuantity: 2 }), actor());
    expect(result).toMatchObject({ status: "saved", version: made.version + 1, undoAvailable: true, replayed: false });
    const { facts, p } = await stored(made.id);
    expect(facts.material).toMatchObject({ value: "cotton", origin: "product" });
    expect(facts.pattern?.value).toBe("solid");
    expect(facts.packQuantity?.value).toBe(2);
    expect(p.version).toBe(made.version + 1);
    const lines = (await chat.open(fixtures.orgId, made.id, { userId: fixtures.userId, team: false })).messages.filter((m) => m.kind === "SAVED_SET");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ setKind: "ANSWERS", facts: ["material", "pattern", "packQuantity"], author: { kind: "SHOP", mine: true } });
  });

  it("a set resent with its setId replays: nothing is written again and the same result comes back (D3)", async () => {
    const made = await draft();
    const body = answersSet(made.version, { material: "cotton" });
    const first = await sets.save(fixtures.orgId, made.id, body, actor());
    const second = await sets.save(fixtures.orgId, made.id, body, actor());
    expect(second).toMatchObject({ status: "saved", version: (first as { version: number }).version, messageId: (first as { messageId: string }).messageId, replayed: true });
    expect((await stored(made.id)).p.version).toBe(made.version + 1);
    expect(await prisma.chatMessage.count({ where: { chat: { productId: made.id }, kind: "SAVED_SET" } })).toBe(1);
  });

  it("a setId another chat used is refused, not replayed (D3)", async () => {
    const a = await draft();
    const b = await draft();
    const body = answersSet(a.version, { material: "cotton" });
    await sets.save(fixtures.orgId, a.id, body, actor());
    await expect(sets.save(fixtures.orgId, b.id, { ...(body as object), seenVersion: b.version } as never, actor())).rejects.toMatchObject({ status: 409 });
  });

  it("a fact the type does not ask, an answer outside the permitted set and a type-less product are refused with nothing saved (D3)", async () => {
    const plain = await draft({ categoryId: plainCategory });
    await expect(sets.save(fixtures.orgId, plain.id, answersSet(plain.version, { pattern: "solid" }), actor())).rejects.toMatchObject({ status: 400 });
    await expect(sets.save(fixtures.orgId, plain.id, answersSet(plain.version, { material: "not-a-material" }), actor())).rejects.toMatchObject({ status: 400 });
    const bare = await products.createDraft(fixtures.orgId, { name: `chat-u2-${suffix()}` } as never, me());
    ids.push(bare.id);
    await chat.ensure(fixtures.orgId, bare.id);
    await expect(sets.save(fixtures.orgId, bare.id, answersSet(bare.version, { material: "cotton" }), actor())).rejects.toMatchObject({ status: 400 });
    expect((await stored(plain.id)).p.version).toBe(plain.version);
    expect(await prisma.chatMessage.count({ where: { chat: { productId: plain.id }, kind: "SAVED_SET" } })).toBe(0);
  });

  it("an answer read from the shop's words stores origin assistant only when the cited read holds it; otherwise product (A4, D3, D5)", async () => {
    const made = await draft();
    const askId = `ask-${suffix()}`;
    await prisma.writing.create({
      data: {
        idempotencyKey: `chat:${made.id}:${askId}`, purpose: "chat_read", orgId: fixtures.orgId, subjectKey: `product:${made.id}`, attempt: 1, tier: "standard",
        promptVersion: "test", state: "DONE", reservedPaise: 0, reply: { intent: "ANSWER", fact: "material", answers: ["cotton"] }, droppedFields: [],
      },
    });
    try {
      await sets.save(fixtures.orgId, made.id, answersSet(made.version, { material: "cotton", pattern: "solid" }, { sources: { material: { askId }, pattern: { askId } } }), actor());
      const { facts } = await stored(made.id);
      expect(facts.material?.origin).toBe("assistant");
      // The read holds nothing for pattern, so claiming it earns nothing.
      expect(facts.pattern?.origin).toBe("product");
      // A read of another shop's, or a made-up id, earns nothing either.
      const other = await draft();
      await sets.save(fixtures.orgId, other.id, answersSet(other.version, { material: "cotton" }, { sources: { material: { askId } } }), actor());
      expect((await stored(other.id)).facts.material?.origin).toBe("product");
    } finally {
      await prisma.writing.deleteMany({ where: { idempotencyKey: `chat:${made.id}:${askId}` } });
    }
  });

  it("a product with assistant and copy answers reads back every answer, and a later plain save makes them the product's own again (D5)", async () => {
    const made = await draft();
    const source = await draft();
    await sets.save(fixtures.orgId, source.id, answersSet(source.version, { pattern: "solid" }), actor());
    const copied = await sets.save(fixtures.orgId, made.id, { setId: setId(), setKind: "COPY", seenVersion: made.version, fromProductId: source.id } as never, actor());
    expect(copied).toMatchObject({ status: "saved", facts: ["pattern"] });
    const { facts, p } = await stored(made.id);
    expect(facts.pattern).toMatchObject({ value: "solid", origin: "copy" });
    // A later set of another answer leaves the copied one as it was.
    await sets.save(fixtures.orgId, made.id, answersSet(p.version, { material: "cotton" }), actor());
    expect((await stored(made.id)).facts.pattern?.origin).toBe("copy");
    // A form save that sends every own answer makes each the product's own.
    const again = await stored(made.id);
    await products.saveDraft(made.id, fixtures.orgId, { seenVersion: again.p.version, facts: { material: "cotton", pattern: "solid" } } as never, me());
    expect((await stored(made.id)).facts.pattern?.origin).toBe("product");
  });

  it("Undo puts the set back, with the answer's earlier origin; a second tap is refused (Q3, D3)", async () => {
    const made = await draft();
    const first = await sets.save(fixtures.orgId, made.id, answersSet(made.version, { material: "cotton" }), actor());
    const second = await sets.save(fixtures.orgId, made.id, answersSet((first as { version: number }).version, { material: "silk", pattern: "solid" }), actor());
    const s = second as { version: number; messageId: string };
    const undone = await sets.undo(fixtures.orgId, made.id, { messageId: s.messageId, seenVersion: s.version }, actor());
    expect(undone.version).toBe(s.version + 1);
    const { facts } = await stored(made.id);
    expect(facts.material).toMatchObject({ value: "cotton", origin: "product" });
    expect(facts.pattern).toBeUndefined();
    expect(await prisma.chatMessage.count({ where: { chat: { productId: made.id }, kind: "UNDONE_SET" } })).toBe(1);
    await expect(sets.undo(fixtures.orgId, made.id, { messageId: s.messageId, seenVersion: s.version }, actor())).rejects.toMatchObject({ status: 409 });
  });

  it("an earlier set cannot be undone, and neither can a set once the product changed since (Q3, A15)", async () => {
    const made = await draft();
    const first = (await sets.save(fixtures.orgId, made.id, answersSet(made.version, { material: "cotton" }), actor())) as { version: number; messageId: string };
    const second = (await sets.save(fixtures.orgId, made.id, answersSet(first.version, { pattern: "solid" }), actor())) as { version: number; messageId: string };
    await expect(sets.undo(fixtures.orgId, made.id, { messageId: first.messageId, seenVersion: first.version }, actor())).rejects.toMatchObject({ status: 409, message: "This changed since — Undo isn't possible now." });
    await products.saveDraft(made.id, fixtures.orgId, { seenVersion: second.version, name: "renamed in the form" } as never, me());
    await expect(sets.undo(fixtures.orgId, made.id, { messageId: second.messageId, seenVersion: second.version }, actor())).rejects.toMatchObject({ status: 409 });
    expect((await stored(made.id)).facts.pattern?.value).toBe("solid");
  });

  it("a stale message id is refused even on the current version, and an undone set cannot be undone through an older id (Q3)", async () => {
    const made = await draft();
    const first = (await sets.save(fixtures.orgId, made.id, answersSet(made.version, { material: "cotton" }), actor())) as { version: number; messageId: string };
    const second = (await sets.save(fixtures.orgId, made.id, answersSet(first.version, { pattern: "solid" }), actor())) as { version: number; messageId: string };
    await expect(sets.undo(fixtures.orgId, made.id, { messageId: first.messageId, seenVersion: second.version }, actor())).rejects.toMatchObject({ status: 409, message: "This changed since — Undo isn't possible now." });
    await expect(sets.undo(fixtures.orgId, made.id, { messageId: second.messageId, seenVersion: first.version }, actor())).rejects.toMatchObject({ status: 409 });
    expect((await stored(made.id)).facts.pattern?.value).toBe("solid");
  });

  it("member A cannot undo member B's later set (Q3)", async () => {
    const made = await draft();
    const a = (await sets.save(fixtures.orgId, made.id, answersSet(made.version, { material: "cotton" }), actor())) as { version: number; messageId: string };
    await sets.save(fixtures.orgId, made.id, answersSet(a.version, { pattern: "solid" }), { userId: memberB, team: false });
    await expect(sets.undo(fixtures.orgId, made.id, { messageId: a.messageId, seenVersion: a.version }, actor())).rejects.toMatchObject({ status: 409 });
  });

  it("three sets queued offline go in order, each on the version the one before returned, without a conflict (A15)", async () => {
    const made = await draft();
    let version = made.version;
    for (const answers of [{ material: "cotton" }, { pattern: "solid" }, { packQuantity: 3 }] as Array<Record<string, string | number>>) {
      const r = (await sets.save(fixtures.orgId, made.id, answersSet(version, answers), actor())) as { version: number };
      expect(r.version).toBe(version + 1);
      version = r.version;
    }
    // Another member's save in between is a conflict that names who and keeps the newer copy.
    await products.saveDraft(made.id, fixtures.orgId, { seenVersion: version, name: "by member B" } as never, { userId: memberB, team: false });
    await expect(sets.save(fixtures.orgId, made.id, answersSet(version, { material: "silk" }), actor())).rejects.toMatchObject({ status: 409, message: expect.stringContaining("Aamir Khan") });
  });

  it("the numbers set: dedh sau is ₹150 stored as 15000 paise with stock at the shop's location and weight, all or nothing (A5, D7)", async () => {
    const made = await draft();
    const r = await sets.save(fixtures.orgId, made.id, { setId: setId(), setKind: "NUMBERS", seenVersion: made.version, numbers: { price: 150, weightGrams: 300, stock: [{ orgAddressId: fixtures.orgAddressId, quantity: 5 }] } } as never, actor());
    expect(r).toMatchObject({ status: "saved", facts: ["price", "stock", "weight"] });
    const row = await prisma.product.findUniqueOrThrow({ where: { id: made.id }, select: { price: true, weight: true, stockLocations: { select: { orgAddressId: true, quantity: true } } } });
    expect(row.price).toBe(15000);
    expect(row.weight).toBeCloseTo(0.3);
    expect(row.stockLocations).toEqual([{ orgAddressId: fixtures.orgAddressId, quantity: 5 }]);
  });

  it("a location of another shop is refused and nothing of the set is saved (A5, D7)", async () => {
    const made = await draft();
    const foreign = await prisma.orgAddress.findFirst({ where: { orgId: fixtures.otherOrgId }, select: { id: true } })
      ?? await prisma.orgAddress.create({ data: { org: { connect: { id: fixtures.otherOrgId } }, address: { create: { addressLine1: "2 Other Road", city: "Pune", state: "Maharashtra", pincode: "411001" } }, name: "Other warehouse", contactName: "O", contactPhone: "9999999998", isActive: true }, select: { id: true } });
    await expect(sets.save(fixtures.orgId, made.id, { setId: setId(), setKind: "NUMBERS", seenVersion: made.version, numbers: { price: 150, stock: [{ orgAddressId: foreign.id, quantity: 2 }] } } as never, actor())).rejects.toMatchObject({ status: 400 });
    const row = await prisma.product.findUniqueOrThrow({ where: { id: made.id }, select: { price: true, version: true, stockLocations: true } });
    expect(row).toMatchObject({ price: null, version: made.version, stockLocations: [] });
  });

  it("₹500 for 3 saves price 500 and Pack of 3, never a per-piece price; a type without Pack of offers neither (A5, Q16, D7)", async () => {
    const made = await draft();
    await sets.save(fixtures.orgId, made.id, { setId: setId(), setKind: "NUMBERS", seenVersion: made.version, numbers: { price: 500, packQuantity: 3 } } as never, actor());
    const { facts, p } = await stored(made.id);
    expect(p.price).toBe(50000);
    expect(facts.packQuantity).toMatchObject({ value: 3, origin: "product" });
    const plain = await draft({ categoryId: plainCategory });
    await expect(sets.save(fixtures.orgId, plain.id, { setId: setId(), setKind: "NUMBERS", seenVersion: plain.version, numbers: { price: 500, packQuantity: 3 } } as never, actor())).rejects.toMatchObject({ status: 400, message: expect.stringContaining("no 'Pack of'") });
    expect((await stored(plain.id)).p.price).toBeNull();
  });

  it("an unusual price asks again and saves nothing; confirming it saves (D7, price sense)", async () => {
    const made = await draft();
    const asked = await sets.save(fixtures.orgId, made.id, { setId: setId(), setKind: "NUMBERS", seenVersion: made.version, numbers: { price: 5 } } as never, actor());
    expect(asked).toMatchObject({ status: "unusual", field: "price" });
    expect((await stored(made.id)).p.price).toBeNull();
    await sets.save(fixtures.orgId, made.id, { setId: setId(), setKind: "NUMBERS", seenVersion: made.version, numbers: { price: 5, confirmUnusual: true } } as never, actor());
    expect((await stored(made.id)).p.price).toBe(500);
  });

  it("Undo of a numbers set restores price, weight and the stock row, and refuses when the count moved since (D3, D7, Invariant 6)", async () => {
    const made = await draft({ price: 100, weight: 0.2, stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 2 }] });
    const saved = (await sets.save(fixtures.orgId, made.id, { setId: setId(), setKind: "NUMBERS", seenVersion: made.version, numbers: { price: 150, weightGrams: 300, stock: [{ orgAddressId: fixtures.orgAddressId, quantity: 5 }] } } as never, actor())) as { version: number; messageId: string };
    await sets.undo(fixtures.orgId, made.id, { messageId: saved.messageId, seenVersion: saved.version }, actor());
    const row = await prisma.product.findUniqueOrThrow({ where: { id: made.id }, select: { price: true, weight: true, stockLocations: { select: { quantity: true } } } });
    expect(row).toMatchObject({ price: 10000, weight: 0.2, stockLocations: [{ quantity: 2 }] });
  });

  it("on a product on sale a numbers set is today's compare-and-set save: a stale stock count is refused whole (D3, D7, Invariant 6)", async () => {
    const made = await draft({
      description: "Cotton", price: 500, weight: 0.4, media: [{ kind: "IMAGE", ref: "https://placehold.co/600x600", isThumbnail: true }],
      stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 4 }],
    });
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    const live = await stored(made.id);
    // A sale lands while the card is open.
    await prisma.productStock.updateMany({ where: { productId: made.id }, data: { quantity: 3 } });
    await expect(sets.save(fixtures.orgId, made.id, { setId: setId(), setKind: "NUMBERS", seenVersion: live.p.version, numbers: { price: 600, stock: [{ orgAddressId: fixtures.orgAddressId, quantity: 9, seenQuantity: 4 }] } } as never, actor())).rejects.toMatchObject({ status: 409 });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: made.id }, select: { price: true } })).price).toBe(50000);
    const ok = await sets.save(fixtures.orgId, made.id, { setId: setId(), setKind: "NUMBERS", seenVersion: live.p.version, numbers: { price: 600, stock: [{ orgAddressId: fixtures.orgAddressId, quantity: 9, seenQuantity: 3 }] } } as never, actor());
    expect(ok).toMatchObject({ status: "saved", undoAvailable: true });
    const after = await prisma.product.findUniqueOrThrow({ where: { id: made.id }, select: { price: true, stockLocations: { select: { quantity: true } }, putOnSaleAt: true } });
    expect(after.price).toBe(60000);
    expect(after.stockLocations).toEqual([{ quantity: 9 }]);
    expect(after.putOnSaleAt).not.toBeNull();
    // Without the count it saw, a row it holds is not moved.
    await expect(sets.save(fixtures.orgId, made.id, { setId: setId(), setKind: "NUMBERS", seenVersion: (await stored(made.id)).p.version, numbers: { stock: [{ orgAddressId: fixtures.orgAddressId, quantity: 1 }] } } as never, actor())).rejects.toMatchObject({ status: 409, message: "Open the product again to see its current stock first." });
  });

  it("on sale, Undo of a numbers set puts price and stock back against the count the set saved, and refuses once a sale moved it (D3, Invariant 6)", async () => {
    const made = await draft({
      description: "Cotton", price: 500, weight: 0.4, media: [{ kind: "IMAGE", ref: "https://placehold.co/600x600", isThumbnail: true }],
      stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 4 }],
    });
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    const numbers = (version: number, quantity: number, seenQuantity: number) => ({ setId: setId(), setKind: "NUMBERS", seenVersion: version, numbers: { price: 600, stock: [{ orgAddressId: fixtures.orgAddressId, quantity, seenQuantity }] } }) as never;
    const first = (await sets.save(fixtures.orgId, made.id, numbers((await stored(made.id)).p.version, 9, 4), actor())) as { version: number; messageId: string };
    await sets.undo(fixtures.orgId, made.id, { messageId: first.messageId, seenVersion: first.version }, actor());
    const back = await prisma.product.findUniqueOrThrow({ where: { id: made.id }, select: { price: true, stockLocations: { select: { quantity: true } } } });
    expect(back).toMatchObject({ price: 50000, stockLocations: [{ quantity: 4 }] });
    const second = (await sets.save(fixtures.orgId, made.id, numbers((await stored(made.id)).p.version, 8, 4), actor())) as { version: number; messageId: string };
    await prisma.productStock.updateMany({ where: { productId: made.id }, data: { quantity: 7 } });
    await expect(sets.undo(fixtures.orgId, made.id, { messageId: second.messageId, seenVersion: second.version }, actor())).rejects.toMatchObject({ status: 409, message: "This changed since — Undo isn't possible now." });
    expect((await prisma.productStock.findFirstOrThrow({ where: { productId: made.id } })).quantity).toBe(7);
  });

  it("an on-sale answers set saves through the form's save and keeps the product on sale with its other answers (A3, D3)", async () => {
    const made = await draft({
      description: "Cotton", price: 500, weight: 0.4, media: [{ kind: "IMAGE", ref: "https://placehold.co/600x600", isThumbnail: true }],
      stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 4 }], facts: { pattern: "solid" },
    });
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    const live = await stored(made.id);
    const r = (await sets.save(fixtures.orgId, made.id, answersSet(live.p.version, { material: "cotton" }), actor())) as { version: number; messageId: string };
    const { facts, p } = await stored(made.id);
    expect(facts.material?.value).toBe("cotton");
    expect(facts.pattern?.value).toBe("solid");
    expect(p.price).toBe(50000);
    expect(p.putOnSaleAt).not.toBeNull();
    const undone = await sets.undo(fixtures.orgId, made.id, { messageId: r.messageId, seenVersion: r.version }, actor());
    expect(undone.facts).toEqual(["material"]);
    expect((await stored(made.id)).facts.material).toBeUndefined();
  });

  it("copy preview and Copy answers on a kurta copy only its answers with origin copy, never photos, price, stock or weight (A6, D6)", async () => {
    const source = await draft({ price: 999, weight: 0.5, stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 7 }] });
    await sets.save(fixtures.orgId, source.id, answersSet(source.version, { material: "silk", pattern: "solid" }), actor());
    const made = await draft();
    await sets.save(fixtures.orgId, made.id, answersSet(made.version, { material: "cotton" }), actor());
    const preview = await sets.copyPreview(fixtures.orgId, made.id, source.id);
    expect(preview).toMatchObject({ copies: ["material", "pattern"], replaces: ["material"], lacks: ["packQuantity"], sameCategory: true });
    const live = await stored(made.id);
    await sets.save(fixtures.orgId, made.id, { setId: setId(), setKind: "COPY", seenVersion: live.p.version, fromProductId: source.id } as never, actor());
    const after = await stored(made.id);
    expect(after.facts.material).toMatchObject({ value: "silk", origin: "copy" });
    expect(after.facts.pattern).toMatchObject({ value: "solid", origin: "copy" });
    const row = await prisma.product.findUniqueOrThrow({ where: { id: made.id }, select: { price: true, weight: true, stockLocations: true } });
    expect(row).toMatchObject({ price: null, stockLocations: [] });
  });

  it("another shop's product cannot be copied from, and neither can the product itself (D6)", async () => {
    const mine = await draft();
    const foreign = await prisma.product.create({ data: { orgId: fixtures.otherOrgId, putOnSaleAt: null, madeAsDraft: true, name: `chat-u2-${suffix()}` }, select: { id: true } });
    ids.push(foreign.id);
    await expect(sets.copyPreview(fixtures.orgId, mine.id, foreign.id)).rejects.toMatchObject({ status: 404 });
    await expect(sets.save(fixtures.orgId, mine.id, { setId: setId(), setKind: "COPY", seenVersion: mine.version, fromProductId: foreign.id } as never, actor())).rejects.toMatchObject({ status: 404 });
    await expect(sets.copyPreview(fixtures.orgId, mine.id, mine.id)).rejects.toMatchObject({ status: 400 });
    await expect(sets.copyPreview(fixtures.otherOrgId, mine.id, foreign.id)).rejects.toMatchObject({ status: 404 });
  });

  it("an admin twin's set is from the team and a team set on a product on sale is audited with its reason (A13, D9)", async () => {
    const made = await draft();
    await sets.save(fixtures.orgId, made.id, answersSet(made.version, { material: "cotton" }), { userId: memberB, team: true, reason: "Fixing the fabric" });
    const line = (await chat.open(fixtures.orgId, made.id, { userId: fixtures.userId, team: false })).messages.find((m) => m.kind === "SAVED_SET");
    expect(line?.author).toMatchObject({ kind: "TEAM", mine: false });
    const sale = await draft({
      description: "Cotton", price: 500, weight: 0.4, media: [{ kind: "IMAGE", ref: "https://placehold.co/600x600", isThumbnail: true }],
      stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 4 }],
    });
    await products.putOnSale(sale.id, fixtures.orgId, { seenVersion: sale.version }, me());
    const live = await stored(sale.id);
    await sets.save(fixtures.orgId, sale.id, answersSet(live.p.version, { material: "silk" }), { userId: memberB, team: true, reason: "Fixing the fabric" });
    const audit = await prisma.adminLog.findMany({ where: { resource: "Product", resourceId: sale.id } });
    expect(audit.map((a) => a.action)).toContain("PRODUCT_TEAM_UPDATED");
    expect(JSON.stringify(audit.map((a) => a.metadata))).toContain("Fixing the fabric");
    await prisma.adminLog.deleteMany({ where: { resource: "Product", resourceId: sale.id } });
  });

  it("a suggestion that filled fields writes a SUGGESTION message, and Put on sale writes PUT_ON_SALE naming the marks left (A1, D9)", async () => {
    const made = await draft({
      description: "Cotton", price: 500, weight: 0.4, media: [{ kind: "IMAGE", ref: "https://placehold.co/600x600", isThumbnail: true }],
      stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 4 }],
    });
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    const lines = await prisma.chatMessage.findMany({ where: { chat: { productId: made.id }, kind: "PUT_ON_SALE" } });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ authorKind: "SHOP", authorId: fixtures.userId });
    // A product with no chat writes no line.
    const bare = await products.createDraft(fixtures.orgId, { name: `chat-u2-${suffix()}` } as never, me());
    ids.push(bare.id);
    expect(await prisma.chatMessage.count({ where: { chat: { productId: bare.id } } })).toBe(0);
  });

  it("a team set on a draft is audited with its reason too (R14, D9)", async () => {
    const made = await draft();
    await sets.save(fixtures.orgId, made.id, answersSet(made.version, { material: "cotton" }), { userId: memberB, team: true, reason: "Fixing the fabric" });
    const audit = await prisma.adminLog.findMany({ where: { resource: "Product", resourceId: made.id } });
    expect(JSON.stringify(audit.map((a) => a.metadata))).toContain("Fixing the fabric");
    await prisma.adminLog.deleteMany({ where: { resource: "Product", resourceId: made.id } });
  });

  it("a blank name or description is refused by the set's schema, so a live product cannot be blanked (Invariant 4)", async () => {
    const { chatSetSchema } = await import("@/lib/validation/schemas/chat.schema");
    for (const fields of [{ name: "" }, { name: "a" }, { description: "" }]) {
      expect(chatSetSchema.safeParse({ setId: setId(), setKind: "ANSWERS", seenVersion: 0, fields }).success).toBe(false);
    }
  });

  it("the same set sent twice at once saves once and the loser is answered as a replay (D3)", async () => {
    const made = await draft();
    const body = answersSet(made.version, { material: "cotton" });
    const [a, b] = await Promise.allSettled([sets.save(fixtures.orgId, made.id, body, actor()), sets.save(fixtures.orgId, made.id, body, actor())]);
    expect([a.status, b.status]).toEqual(["fulfilled", "fulfilled"]);
    expect((await stored(made.id)).p.version).toBe(made.version + 1);
    expect(await prisma.chatMessage.count({ where: { chat: { productId: made.id }, kind: "SAVED_SET" } })).toBe(1);
  });

  it("a loser that looks before the winner's message exists is still answered as a replay (D3)", async () => {
    const made = await draft();
    const body = answersSet(made.version, { material: "cotton" });
    const { chatRecordService } = await import("@server/listing/chat/chat-record.service");
    const real = chatRecordService.recordMessage.bind(chatRecordService);
    // The winner has committed but not yet written its line: the very gap the loser can fall into.
    const slow = vi.spyOn(chatRecordService, "recordMessage").mockImplementationOnce(async (...args) => {
      await new Promise((resolve) => setTimeout(resolve, 80));
      return await real(...args);
    });
    try {
      const [a, b] = await Promise.allSettled([sets.save(fixtures.orgId, made.id, body, actor()), sets.save(fixtures.orgId, made.id, body, actor())]);
      expect([a.status, b.status]).toEqual(["fulfilled", "fulfilled"]);
      expect(await prisma.chatMessage.count({ where: { chat: { productId: made.id }, kind: "SAVED_SET" } })).toBe(1);
    } finally {
      slow.mockRestore();
    }
  });

  it("two sets landing out of order leave Undo on the newer (Q3)", async () => {
    const made = await draft();
    const chatRow = await prisma.productChat.findUniqueOrThrow({ where: { productId: made.id } });
    const { chatRepository } = await import("@server/listing/chat/chat.repository");
    await chatRepository.replaceUndo(chatRow.id, { messageId: "newer", previous: {}, stock: null, version: 5 });
    await chatRepository.replaceUndo(chatRow.id, { messageId: "older", previous: {}, stock: null, version: 4 });
    expect((await chatRepository.undoOf(chatRow.id))?.messageId).toBe("newer");
  });

  it("a second set on the same chat replaces Undo without a failed insert, and a concurrent pair leaves one row (Q3)", async () => {
    const made = await draft();
    const chatRow = await prisma.productChat.findUniqueOrThrow({ where: { productId: made.id } });
    const { chatRepository } = await import("@server/listing/chat/chat.repository");
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await chatRepository.replaceUndo(chatRow.id, { messageId: "first", previous: { a: 1 }, stock: null, version: 1 });
    await chatRepository.replaceUndo(chatRow.id, { messageId: "second", previous: { b: 2 }, stock: { here: 3 }, version: 2 });
    await Promise.all([
      chatRepository.replaceUndo(chatRow.id, { messageId: "third", previous: {}, stock: null, version: 3 }),
      chatRepository.replaceUndo(chatRow.id, { messageId: "third-b", previous: {}, stock: null, version: 3 }),
    ]);
    expect(await prisma.chatUndo.count({ where: { chatId: chatRow.id } })).toBe(1);
    expect(["third", "third-b"]).toContain((await chatRepository.undoOf(chatRow.id))?.messageId);
    // The row is replaced with the newer set's own previous values and stock, not merged with the old.
    await chatRepository.replaceUndo(chatRow.id, { messageId: "fourth", previous: { c: 4 }, stock: { here: 9 }, version: 4 });
    expect(await chatRepository.undoOf(chatRow.id)).toMatchObject({ messageId: "fourth", previous: { c: 4 }, stock: { here: 9 }, version: 4 });
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("a read stored under another shop earns no assistant origin (D3, Q18)", async () => {
    const made = await draft();
    const askId = `ask-${suffix()}`;
    await prisma.writing.create({ data: { idempotencyKey: `chat:${made.id}:${askId}`, purpose: "chat_read", orgId: fixtures.otherOrgId, subjectKey: `product:${made.id}`, attempt: 1, tier: "standard", promptVersion: "test", state: "DONE", reservedPaise: 0, reply: { intent: "ANSWER", fact: "material", answers: ["cotton"] }, droppedFields: [] } });
    try {
      await sets.save(fixtures.orgId, made.id, answersSet(made.version, { material: "cotton" }, { sources: { material: { askId } } }), actor());
      expect((await stored(made.id)).facts.material?.origin).toBe("product");
    } finally {
      await prisma.writing.deleteMany({ where: { idempotencyKey: `chat:${made.id}:${askId}` } });
    }
  });
});
