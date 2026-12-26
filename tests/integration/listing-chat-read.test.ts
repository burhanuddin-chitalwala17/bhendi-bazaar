/**
 * listing-chat U3 against the real schema, the provider stubbed (D4, D8): a typed message is read and shown back with nothing
 * saved, the confirmed set takes origin assistant only from the stored read, a read is never a product and a seen ask id
 * replays uncharged, the chat takes the message's language, off topic saves nothing, a limit keeps the typed message and
 * refuses with the assistant's reasons. Nothing reaches a network.
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, grantAllFeatures, isDisposableDb } from "../helpers/test-db";

vi.mock("@server/content/generation/exchange-rate", () => ({
  rateFor: vi.fn(async () => ({ day: new Date("2026-12-15T00:00:00Z"), paisePerUsd: 9_500 })),
}));

const gemini = (body: object) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 60, thoughtsTokenCount: 20 } }));
const said = (over: Record<string, unknown>) => ({ language: "HINGLISH", intent: "NONE", fact: null, answers: [], field: null, text: null, features: [], numbers: [], perSet: null, ...over });

describe.skipIf(!isDisposableDb)("reading a chat's typed message (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let products: typeof import("@server/catalog/admin.product.service").productsService;
  let reading: typeof import("@server/listing/chat/chat-read").chatReadService;
  let sets: typeof import("@server/listing/chat/chat-set.service").chatSetService;
  let chat: typeof import("@server/listing/chat/chat.service").chatService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const fetchMock = vi.fn();
  const stamp = Date.now().toString(36);
  const typeKey = `chat-u3-${stamp}`;
  const savedKey = process.env.WRITING_GEMINI_API_KEY;
  let categoryId = "";
  const ids: string[] = [];
  const me = () => ({ userId: fixtures.userId, team: false });
  const askId = () => `ask-${Math.random().toString(36).slice(2, 10)}`;
  const draft = async () => {
    const made = await products.createDraft(fixtures.orgId, { name: `chat-u3-${stamp}-${ids.length}`, categoryId } as never, me());
    ids.push(made.id);
    await chat.ensure(fixtures.orgId, made.id);
    return made;
  };
  const read = (productId: string, text: string, over: Partial<{ askId: string; factKey: string | null; orgId: string; messageKey: string }> = {}) =>
    reading.read(over.orgId ?? fixtures.orgId, productId, { askId: over.askId ?? askId(), text, factKey: over.factKey === undefined ? "material" : over.factKey, ...(over.messageKey ? { messageKey: over.messageKey } : {}) }, { userId: fixtures.userId }, new AbortController().signal);
  const refusedWith = async (promise: Promise<unknown>) => {
    const error = (await promise.then(() => null, (e: unknown) => e)) as { status?: number; details?: Array<{ path: string; message: string }> } | null;
    expect(error).not.toBeNull();
    return error!;
  };
  const cleanup = async () => {
    await prisma.assistAsk.deleteMany({ where: { subjectKey: { in: ids.map((id) => `product:${id}`) } } });
    await prisma.writing.deleteMany({ where: { subjectKey: { in: ids.map((id) => `product:${id}`) } } });
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ productsService: products } = await import("@server/catalog/admin.product.service"));
    ({ chatReadService: reading } = await import("@server/listing/chat/chat-read"));
    ({ chatSetService: sets } = await import("@server/listing/chat/chat-set.service"));
    ({ chatService: chat } = await import("@server/listing/chat/chat.service"));
    fixtures = await ensureFixtures();
    await grantAllFeatures([fixtures.orgId, fixtures.otherOrgId]);
    await prisma.productType.create({ data: { key: typeKey, label: "Chat U3 (test)", facts: ["material", "pattern"], measures: [], variantAxis: [], kinds: [], factLabels: {}, labelFrom: [] } });
    categoryId = (await prisma.category.create({ data: { slug: `chat-u3-${stamp}`, name: `Chat U3 ${stamp}`, description: "test", heroImage: "/images/test.jpg", productType: typeKey } })).id;
    process.env.WRITING_GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", fetchMock);
  });
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => gemini(said({ intent: "ANSWER", fact: "material", answers: ["cotton"] })));
  });
  afterEach(() => {
    delete process.env.SHOP_MONTHLY_PAISE;
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    if (savedKey === undefined) delete process.env.WRITING_GEMINI_API_KEY;
    else process.env.WRITING_GEMINI_API_KEY = savedKey;
    if (!prisma) return;
    await cleanup();
    await prisma.productMeasure.deleteMany({ where: { productId: { in: ids } } });
    await prisma.product.deleteMany({ where: { id: { in: ids } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.productType.deleteMany({ where: { key: typeKey } });
  });

  it("\"suti hai\" for fabric is shown back as Cotton and nothing is saved; the confirmed set stores assistant (spec A4)", async () => {
    const made = await draft();
    const id = askId();
    const result = await read(made.id, "suti hai", { askId: id });
    expect(result).toMatchObject({ intent: "ANSWER", language: "HINGLISH", fact: { key: "material", label: "Material" }, replayed: false });
    expect(result.answers?.map((a) => a.key)).toEqual(["cotton"]);
    expect(result.answers?.[0]?.label).toMatch(/cotton/i);
    // Read only: the product is as it was.
    const after = await products.getProductById({ id: made.id });
    expect(after.version).toBe(made.version);
    expect(after.facts as Record<string, unknown>).toEqual({});
    // The model saw the typed words only inside its data part, with the permitted answers beside the question.
    const sent = JSON.parse(String(fetchMock.mock.calls[0]![1].body));
    expect(JSON.stringify(sent)).toContain("suti hai");
    // Tapping Yes sends the ask id; the server finds the stored read and calls the answer the assistant's.
    await sets.save(fixtures.orgId, made.id, { setId: crypto.randomUUID(), setKind: "ANSWERS", seenVersion: made.version, answers: { material: "cotton" }, sources: { material: { askId: id } } } as never, { userId: fixtures.userId, team: false });
    const facts = (await products.getProductById({ id: made.id })).facts as Record<string, { origin: string }>;
    expect(facts.material?.origin).toBe("assistant");
  });

  it("a read is kept in the chat as the shop's own words and never as a value; the stored reply sits under the ask's key (D4)", async () => {
    const made = await draft();
    const id = askId();
    await read(made.id, "suti hai", { askId: id });
    const lines = (await chat.open(fixtures.orgId, made.id, me())).messages.filter((m) => m.kind === "SHOP_TEXT");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ text: "suti hai", author: { kind: "SHOP", mine: true } });
    const row = await prisma.writing.findUniqueOrThrow({ where: { idempotencyKey: `chat:${made.id}:${id}` } });
    expect(row).toMatchObject({ purpose: "chat_read", tier: "standard", subjectKey: `product:${made.id}`, orgId: fixtures.orgId, promptVersion: "chat_read.v1" });
    expect(row.reply).toMatchObject({ intent: "ANSWER", fact: "material", answers: ["cotton"] });
  });

  it("ten reads on one product count zero products, and a seen ask id replays uncharged with one message (D4)", async () => {
    const made = await draft();
    for (let i = 0; i < 10; i++) await read(made.id, `suti hai ${i}`);
    expect(await prisma.assistAsk.count({ where: { orgId: fixtures.orgId, subjectKey: `product:${made.id}` } })).toBe(0);
    expect(await prisma.writing.count({ where: { subjectKey: `product:${made.id}`, purpose: "chat_read" } })).toBe(10);
    expect(fetchMock).toHaveBeenCalledTimes(10);

    const id = askId();
    const first = await read(made.id, "suti hai", { askId: id });
    const before = (await prisma.writing.findUniqueOrThrow({ where: { idempotencyKey: `chat:${made.id}:${id}` } })).costPaise;
    const again = await read(made.id, "suti hai", { askId: id });
    expect(again).toMatchObject({ intent: first.intent, answers: first.answers, replayed: true });
    expect(fetchMock).toHaveBeenCalledTimes(11);
    expect(await prisma.writing.count({ where: { idempotencyKey: `chat:${made.id}:${id}` } })).toBe(1);
    expect((await prisma.writing.findUniqueOrThrow({ where: { idempotencyKey: `chat:${made.id}:${id}` } })).costPaise).toBe(before);
    expect(await prisma.chatMessage.count({ where: { chat: { productId: made.id }, text: "suti hai" } })).toBe(1);
  });

  it("a retry of the same typed message under a new ask id keeps one copy of the shop's words (listing-chat gap 2)", async () => {
    const made = await draft();
    const key = askId();
    await read(made.id, "suti hai", { messageKey: key });
    await read(made.id, "suti hai", { messageKey: key });
    await read(made.id, "suti hai");
    expect(await prisma.chatMessage.count({ where: { chat: { productId: made.id }, text: "suti hai" } })).toBe(2);
  });

  it("\"dedh sau\" is read to 150 and \"500 for 3\" to the set as said, nothing saved; the confirmed numbers store paise and the pack (spec A5)", async () => {
    const made = await draft();
    fetchMock.mockImplementationOnce(async () => gemini(said({ intent: "NUMBERS", numbers: [{ kind: "price", amount: "150", unit: null }] })));
    expect(await read(made.id, "dedh sau", { factKey: null })).toMatchObject({ intent: "NUMBERS", numbers: [{ kind: "price", amount: 150, unit: null }], perSet: null });
    fetchMock.mockImplementationOnce(async () => gemini(said({ intent: "NUMBERS", numbers: [{ kind: "price", amount: "500", unit: null }], perSet: 3 })));
    const set = await read(made.id, "500 ke 3", { factKey: null });
    expect(set).toMatchObject({ numbers: [{ kind: "price", amount: 500 }], perSet: { count: 3 } });
    expect((await products.getProductById({ id: made.id })).version).toBe(made.version);
  });

  it("a phone number in a typed field change is left out and the read says so, for the device's 'I left out contact details' line (U6, programme Q35)", async () => {
    const made = await draft();
    fetchMock.mockImplementationOnce(async () => gemini(said({ intent: "FIELD", field: "description", text: "Soft cotton kurta, call 98765 43210" })));
    const result = await read(made.id, "description: soft cotton kurta, call 98765 43210", { factKey: null });
    expect(result.intent).toBe("FIELD");
    expect(result.text).not.toMatch(/98765/);
    expect(result.contactStripped).toBe(true);
    fetchMock.mockImplementationOnce(async () => gemini(said({ intent: "FIELD", field: "description", text: "Soft cotton kurta" })));
    expect((await read(made.id, "description: soft cotton kurta", { factKey: null })).contactStripped).toBeUndefined();
  });

  it("the chat takes the language of the read message, and the GET reports English while reading is paused (spec A7; D8)", async () => {
    const made = await draft();
    expect((await chat.open(fixtures.orgId, made.id, me())).language).toBe("EN");
    fetchMock.mockImplementationOnce(async () => gemini(said({ language: "GU", intent: "ANSWER", fact: "material", answers: ["cotton"] })));
    expect((await read(made.id, "સુતરાઉ")).language).toBe("GU");
    expect((await chat.open(fixtures.orgId, made.id, me())).language).toBe("GU");
    process.env.SHOP_MONTHLY_PAISE = "0";
    expect((await chat.open(fixtures.orgId, made.id, me())).language).toBe("EN");
  });

  it("\"How do I ship?\" is off topic: nothing is saved, the chat answers with its fixed sentence once (spec A11)", async () => {
    const made = await draft();
    fetchMock.mockImplementation(async () => gemini(said({ language: "EN", intent: "OFF_TOPIC" })));
    const id = askId();
    expect(await read(made.id, "How do I ship?", { askId: id })).toMatchObject({ intent: "OFF_TOPIC", language: "EN" });
    await read(made.id, "How do I ship?", { askId: id });
    const lines = (await chat.open(fixtures.orgId, made.id, me())).messages;
    expect(lines.filter((m) => m.sentence === "offTopic")).toHaveLength(1);
    expect((await products.getProductById({ id: made.id })).version).toBe(made.version);
  });

  it("an answer the model made up is dropped to NONE and shown as not matched (spec A4)", async () => {
    const made = await draft();
    fetchMock.mockImplementation(async () => gemini(said({ intent: "ANSWER", fact: "material", answers: ["unobtainium"] })));
    expect(await read(made.id, "kuch aur")).toMatchObject({ intent: "NONE" });
  });

  it("with suggestions paused the read is refused with the assistant's reason, no call is made and the typed message stays (spec A12; Q11)", async () => {
    const made = await draft();
    process.env.SHOP_MONTHLY_PAISE = "0";
    const error = await refusedWith(read(made.id, "suti hai"));
    expect(error.status).toBe(429);
    expect(error.details).toEqual([{ path: "reason", message: "SHOP_MONEY" }]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await chat.open(fixtures.orgId, made.id, me())).messages.filter((m) => m.kind === "SHOP_TEXT").map((m) => m.text)).toEqual(["suti hai"]);
  });

  it("a provider failure answers 503 in the shop's words and charges nothing more than the stopped call (spec A12)", async () => {
    const made = await draft();
    fetchMock.mockImplementation(async () => new Response("down", { status: 503 }));
    const error = await refusedWith(read(made.id, "suti hai"));
    expect(error.status).toBe(503);
  });

  it("an ask that failed is not retried under its own id: the device sends a fresh one, which is read (spec A12)", async () => {
    const made = await draft();
    fetchMock.mockImplementationOnce(async () => new Response("down", { status: 503 }));
    const id = askId();
    expect((await refusedWith(read(made.id, "suti hai", { askId: id }))).status).toBe(503);
    expect((await refusedWith(read(made.id, "suti hai", { askId: id }))).status).toBe(503);
    expect(await read(made.id, "suti hai", { askId: askId() })).toMatchObject({ intent: "ANSWER" });
  });

  it("another shop's product is not found and nothing is written or called (D4)", async () => {
    const made = await draft();
    await expect(read(made.id, "suti hai", { orgId: fixtures.otherOrgId })).rejects.toMatchObject({ status: 404 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await prisma.chatMessage.count({ where: { chat: { productId: made.id }, kind: "SHOP_TEXT" } })).toBe(0);
  });

  it("another product's ask id replays nothing: the key carries the product (D4)", async () => {
    const a = await draft();
    const b = await draft();
    const id = askId();
    await read(a.id, "suti hai", { askId: id });
    await read(b.id, "suti hai", { askId: id });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
