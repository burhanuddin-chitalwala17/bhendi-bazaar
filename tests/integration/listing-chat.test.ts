/**
 * listing-chat U1 against the real schema (D1, D2, D11, D12 in part): the chat's upsert, its read path and paging, who is
 * named, the message that never fails a command, the question walk, and the switch counts that outlive a draft.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ensureFixtures, grantAllFeatures, isDisposableDb } from "../helpers/test-db";

const PREFIX = "chat-";

describe.skipIf(!isDisposableDb)("the conversation (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let products: typeof import("@server/catalog/admin.product.service").productsService;
  let chat: typeof import("@server/listing/chat/chat.service").chatService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  let memberB: string;
  const ids: string[] = [];
  const suffix = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const me = () => ({ userId: fixtures.userId, team: false });
  const viewer = () => ({ userId: fixtures.userId, team: false });
  const draft = async (fields: Record<string, unknown> = {}) => {
    const made = await products.createDraft(fixtures.orgId, { name: `${PREFIX}${suffix()}`, ...fields } as never, me());
    ids.push(made.id);
    return made;
  };
  const say = (productId: string, over: Record<string, unknown> = {}) =>
    chat.recordMessage({ productId, authorKind: "CHAT", kind: "CHAT_SENTENCE", sentence: "offTopic", ...over } as never);

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ productsService: products } = await import("@server/catalog/admin.product.service"));
    ({ chatService: chat } = await import("@server/listing/chat/chat.service"));
    fixtures = await ensureFixtures();
    await grantAllFeatures([fixtures.orgId, fixtures.otherOrgId]);
    memberB = (await prisma.user.create({ data: { name: "Aamir Khan", email: `${PREFIX}${suffix()}@example.invalid` }, select: { id: true } })).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.productMeasure.deleteMany({ where: { productId: { in: ids } } });
    await prisma.product.deleteMany({ where: { id: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: memberB } });
  });

  it("two first openings of a product make one chat, with one opening sentence (spec A1)", async () => {
    const made = await draft();
    const [a, b] = await Promise.all([chat.ensure(fixtures.orgId, made.id), chat.ensure(fixtures.orgId, made.id)]);
    expect(a.id).toBe(b.id);
    expect(await prisma.productChat.count({ where: { productId: made.id } })).toBe(1);
    expect(await prisma.chatMessage.count({ where: { chatId: a.id, sentence: "openedNew" } })).toBe(1);
  });

  it("opening a product made without the chat makes its chat and lists what buyers still want to know (spec A10, R11)", async () => {
    const made = await draft({ price: 500 });
    expect(await prisma.productChat.count({ where: { productId: made.id } })).toBe(0);
    const opened = await chat.open(fixtures.orgId, made.id, viewer());
    expect(opened.messages.map((m) => m.sentence)).toEqual(["openedExisting"]);
    expect(opened.product).toMatchObject({ id: made.id, onSale: false, version: made.version });
    expect(opened.questions.map((q) => q.key)).toEqual(expect.arrayContaining(["photo", "category", "stock", "weight", "description"]));
    expect(opened.questions.map((q) => q.key)).not.toContain("price");
    expect(opened.questions[0]).toMatchObject({ section: "MINIMUM" });
    expect(opened).toMatchObject({ noType: true, ready: false });
    expect((await chat.open(fixtures.orgId, made.id, viewer())).chatId).toBe(opened.chatId);
  });

  it("another shop's product is a 404 and makes no chat (spec R11)", async () => {
    const made = await draft();
    await expect(chat.open(fixtures.otherOrgId, made.id, viewer())).rejects.toMatchObject({ status: 404 });
    await expect(chat.ensure(fixtures.otherOrgId, made.id)).rejects.toMatchObject({ status: 404 });
    await expect(chat.switched(fixtures.otherOrgId, made.id, "FORM", null)).rejects.toMatchObject({ status: 404 });
    expect(await prisma.productChat.count({ where: { productId: made.id } })).toBe(0);
    await expect(chat.page(fixtures.otherOrgId, made.id, { after: "x" }, viewer())).rejects.toMatchObject({ status: 404 });
  });

  it("earlier messages come 30 at a time, newest page first, and a new one is read after a held id (spec R15)", async () => {
    const made = await draft();
    const { id: chatId } = await chat.ensure(fixtures.orgId, made.id);
    for (let i = 0; i < 40; i++) await say(made.id, { facts: [`k${i}`] });
    const first = await chat.open(fixtures.orgId, made.id, viewer());
    expect(first.messages).toHaveLength(30);
    expect(first.hasMore).toBe(true);
    expect(first.messages.at(-1)?.facts).toEqual(["k39"]);
    const earlier = await chat.page(fixtures.orgId, made.id, { before: first.messages[0]!.id }, viewer());
    expect(earlier.messages).toHaveLength(11); // 41 in all: the opening sentence and 40
    expect(earlier.hasMore).toBe(false);
    expect(earlier.messages[0]?.sentence).toBe("openedNew");
    await say(made.id, { facts: ["fresh"] });
    const since = await chat.page(fixtures.orgId, made.id, { after: first.messages.at(-1)!.id }, viewer());
    expect(since.messages.map((m) => m.facts)).toEqual([["fresh"]]);
    expect(since.hasMore).toBe(false);
    // A message of another chat is no way to read this one.
    const other = await draft();
    const otherChat = await chat.ensure(fixtures.orgId, other.id);
    const foreign = (await prisma.chatMessage.findFirstOrThrow({ where: { chatId: otherChat.id } })).id;
    await expect(chat.page(fixtures.orgId, made.id, { before: foreign }, viewer())).rejects.toMatchObject({ status: 404 });
    expect(chatId).toBeTruthy();
  });

  it("a team line says so and another member's is named; the reader's own is theirs (spec A13, R14)", async () => {
    const made = await draft();
    await chat.ensure(fixtures.orgId, made.id);
    await say(made.id, { authorKind: "TEAM", authorId: "an-admin", kind: "SAVED_SET", sentence: undefined, setKind: "ANSWERS", facts: ["colour"] });
    await say(made.id, { authorKind: "SHOP", authorId: memberB, kind: "SHOP_TEXT", sentence: undefined, text: "suti hai" });
    await say(made.id, { authorKind: "SHOP", authorId: fixtures.userId, kind: "SHOP_TEXT", sentence: undefined, text: "mine" });
    const lines = (await chat.open(fixtures.orgId, made.id, viewer())).messages;
    expect(lines.find((m) => m.facts[0] === "colour")?.author).toEqual({ kind: "TEAM", name: null, mine: false });
    expect(lines.find((m) => m.text === "suti hai")?.author).toEqual({ kind: "SHOP", name: "Aamir Khan", mine: false });
    expect(lines.find((m) => m.text === "mine")?.author).toEqual({ kind: "SHOP", name: null, mine: true });
  });

  it("a message never fails the command that follows: no chat, a seen setId and too-long words write nothing (D1, D3)", async () => {
    const none = await draft();
    await expect(say(none.id)).resolves.toBeNull();
    expect(await prisma.productChat.count({ where: { productId: none.id } })).toBe(0);

    const made = await draft();
    const { id: chatId } = await chat.ensure(fixtures.orgId, made.id);
    const setId = crypto.randomUUID();
    const first = await say(made.id, { kind: "SAVED_SET", sentence: undefined, setKind: "ANSWERS", facts: ["colour"], setId });
    expect(first).not.toBeNull();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(say(made.id, { kind: "SAVED_SET", sentence: undefined, setKind: "ANSWERS", facts: ["colour"], setId })).resolves.toBeNull();
    // A replay is a quiet no-op, not a swallowed unique-key failure.
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
    expect(await prisma.chatMessage.count({ where: { chatId, setId } })).toBe(1);

    const quiet = (await prisma.productChat.findUniqueOrThrow({ where: { id: chatId } })).lastMessageAt;
    await expect(say(made.id, { authorKind: "SHOP", kind: "SHOP_TEXT", sentence: undefined, text: "x".repeat(2001) })).resolves.toBeNull();
    expect((await prisma.productChat.findUniqueOrThrow({ where: { id: chatId } })).lastMessageAt).toEqual(quiet);
  });

  it("a message moves the chat's last-message time (D1)", async () => {
    const made = await draft();
    const { id: chatId } = await chat.ensure(fixtures.orgId, made.id);
    const before = (await prisma.productChat.findUniqueOrThrow({ where: { id: chatId } })).lastMessageAt;
    await new Promise((r) => setTimeout(r, 15));
    await say(made.id);
    expect((await prisma.productChat.findUniqueOrThrow({ where: { id: chatId } })).lastMessageAt.getTime()).toBeGreaterThan(before.getTime());
  });

  it("with the feature off the chat still opens, reads as unavailable, and speaks English (spec A7, A12, R13)", async () => {
    const made = await draft();
    await chat.ensure(fixtures.orgId, made.id);
    await prisma.productChat.update({ where: { productId: made.id }, data: { language: "GU" } });
    expect((await chat.open(fixtures.orgId, made.id, viewer())).language).toBe("GU");
    await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: false } });
    try {
      const opened = await chat.open(fixtures.orgId, made.id, viewer());
      expect(opened.language).toBe("EN");
      expect(opened.reading).toMatchObject({ available: false, refusal: "FEATURE_OFF" });
      expect(opened.questions.length).toBeGreaterThan(0);
    } finally {
      await grantAllFeatures([fixtures.orgId]);
      await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: true } });
    }
  });

  it("a minimum that is met says ready, once, and not on a product already on sale (spec A8)", async () => {
    const made = await draft({
      description: "Cotton", price: 500, categoryId: fixtures.categoryId, weight: 0.4,
      media: [{ kind: "IMAGE", ref: "https://placehold.co/600x600", isThumbnail: true }],
      stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 2 }],
    });
    const opened = await chat.open(fixtures.orgId, made.id, viewer());
    expect(opened.ready).toBe(true);
    expect(opened.product.missing).toEqual([]);
    expect(opened.questions.every((q) => q.section !== "MINIMUM")).toBe(true);
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    expect((await chat.open(fixtures.orgId, made.id, viewer())).ready).toBe(false);
  });

  it("the chat reports what the numbers card and Same as need: the category, the stock rows, the unchecked count and whether 'Pack of' is asked (U6, D6, D7)", async () => {
    const made = await draft({ price: 500, categoryId: fixtures.categoryId, stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 4 }] });
    const opened = await chat.open(fixtures.orgId, made.id, viewer());
    expect(opened.product.categoryId).toBe(fixtures.categoryId);
    expect(opened.product.stock).toEqual([{ orgAddressId: fixtures.orgAddressId, quantity: 4 }]);
    expect(opened.product.marked).toBe(0);
    expect(typeof opened.packOf).toBe("boolean");
    const bare = await draft();
    expect((await chat.open(fixtures.orgId, bare.id, viewer())).packOf).toBe(false);
  });

  it("switches are counted with the question open, capped at 50 entries, and survive a removed draft (spec A14, R17)", async () => {
    const made = await draft();
    await chat.ensure(fixtures.orgId, made.id);
    await chat.switched(fixtures.orgId, made.id, "FORM", "colour");
    await chat.switched(fixtures.orgId, made.id, "CHAT", null);
    await Promise.all(Array.from({ length: 3 }, () => chat.switched(fixtures.orgId, made.id, "FORM", "fit")));
    const row = () => prisma.productMeasure.findUniqueOrThrow({ where: { productId: made.id } });
    expect(await row()).toMatchObject({ switchesToForm: 4, switchesToChat: 1 });
    expect(((await row()).switchQuestions as unknown[]).slice(0, 2)).toEqual(["colour", null]);
    for (let i = 0; i < 60; i++) await chat.switched(fixtures.orgId, made.id, "FORM", `q${i}`);
    expect(await row()).toMatchObject({ switchesToForm: 64 });
    expect((await row()).switchQuestions as unknown[]).toHaveLength(50);

    await products.removeDraft(made.id, fixtures.orgId);
    expect(await prisma.productChat.count({ where: { productId: made.id } })).toBe(0);
    expect(await prisma.chatMessage.count({ where: { chat: { productId: made.id } } })).toBe(0);
    expect(await row()).toMatchObject({ switchesToForm: 64, switchesToChat: 1 });
  });

  it("removing a draft takes its messages and its undo record with it (spec A14, Q5)", async () => {
    const made = await draft();
    const { id: chatId } = await chat.ensure(fixtures.orgId, made.id);
    const message = (await prisma.chatMessage.findFirstOrThrow({ where: { chatId } })).id;
    await prisma.chatUndo.create({ data: { chatId, messageId: message, previous: {}, version: 1 } });
    await products.removeDraft(made.id, fixtures.orgId);
    expect(await prisma.chatMessage.count({ where: { chatId } })).toBe(0);
    expect(await prisma.chatUndo.count({ where: { chatId } })).toBe(0);
  });
});
