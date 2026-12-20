/**
 * ai-listing-assist U5 against the real schema, the provider stubbed: replay on the device's ask id, the per-shop product
 * counts, the refusals recorded after their rollback, a late or abandoned call applying nothing, a refused photo
 * ending the ask, the product's own photos only, and kept/edited/cleared counted at Put on sale (D12, D16, D17).
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const readImage = vi.fn(async (_id: string) => ({ bytes: Buffer.from("photo"), mimeType: "image/webp" }));
vi.mock("@server/catalog/media-asset.service", async (original) => {
  const real = await original<typeof import("@server/catalog/media-asset.service")>();
  return { mediaAssetService: { ...real.mediaAssetService, readImageForModel: (id: string) => readImage(id) } };
});
vi.mock("@server/content/generation/exchange-rate", () => ({
  rateFor: vi.fn(async () => ({ day: new Date("2026-12-15T00:00:00Z"), paisePerUsd: 9_500 })),
}));

const PREFIX = "assist-";
const LIMIT_VARS = ["SHOP_DAILY_PRODUCTS", "SHOP_MONTHLY_PRODUCTS", "AI_LISTING_ENABLED", "SHOP_MONTHLY_PAISE"];
const gemini = (body: object, finishReason = "STOP") =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] }, finishReason }], usageMetadata: { promptTokenCount: 3_000, candidatesTokenCount: 200, thoughtsTokenCount: 100 } }));

describe.skipIf(!isDisposableDb)("the assistant's ask (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let assist: typeof import("@server/listing/assist/assist.service").assistService;
  let products: typeof import("@server/catalog/admin.product.service").productsService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  let leaf: string;
  const fetchMock = vi.fn();
  const saved = Object.fromEntries(LIMIT_VARS.map((name) => [name, process.env[name]]));
  const savedKey = process.env.WRITING_GEMINI_API_KEY;
  const ids: string[] = [];
  const assetIds: string[] = [];
  const stamp = Date.now().toString(36);
  const me = () => ({ userId: fixtures.userId, team: false });
  const uuid = () => crypto.randomUUID();

  const REPLY = () => ({ name: "Blue cotton kurta", description: "A blue kurta in soft cotton.", keyFeatures: ["Soft cotton", "Straight cut"], categoryId: leaf });
  const ask = (productId: string, over: Partial<{ askId: string; notes: string; arrivedAt: number; signal: AbortSignal; orgId: string }> = {}) =>
    assist.suggest({ orgId: fixtures.orgId, productId, askId: uuid(), notes: "cotton kurta", arrivedAt: Date.now(), signal: new AbortController().signal, ...over });

  async function photo() {
    const { mediaAssetRepository } = await import("@server/catalog/media-asset.repository");
    const key = `${stamp}/${Math.random().toString(36).slice(2)}.webp`;
    const asset = await mediaAssetRepository.createReady({ orgId: fixtures.orgId, uploaderId: fixtures.userId, ref: `https://media.test/${key}`, objectKey: key, mimeType: "image/webp", bytes: 1000, width: 1200, height: 1200 });
    assetIds.push(asset.id);
    return { id: asset.id, ref: asset.ref };
  }
  async function draft(fields: Record<string, unknown> = {}, photos = 1) {
    const media = await Promise.all(Array.from({ length: photos }, async (_, i) => ({ kind: "IMAGE", ref: (await photo()).ref, isThumbnail: i === 0 })));
    const made = await products.createDraft(fixtures.orgId, { name: `${PREFIX}${stamp}-${ids.length}`, media, ...fields } as never, me());
    ids.push(made.id);
    return made;
  }
  const row = (id: string) => prisma.product.findUniqueOrThrow({ where: { id }, select: { name: true, description: true, keyFeatures: true, categoryId: true, price: true, weight: true, version: true, suggestionMarks: true, putOnSaleAt: true } });
  const refusedWith = async (promise: Promise<unknown>) => {
    const error = (await promise.then(() => null, (e: unknown) => e)) as { status?: number; details?: Array<{ path: string; message: string }> } | null;
    expect(error).not.toBeNull();
    return error!;
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ assistService: assist } = await import("@server/listing/assist/assist.service"));
    ({ productsService: products } = await import("@server/catalog/admin.product.service"));
    const { categoryService } = await import("@server/catalog/category.service");
    fixtures = await ensureFixtures();
    leaf = (await categoryService.leafPaths())[0]!.id;
    process.env.WRITING_GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", fetchMock);
  });
  beforeEach(async () => {
    fetchMock.mockReset();
    readImage.mockClear();
    fetchMock.mockImplementation(async () => gemini(REPLY()));
    await prisma.assistAsk.deleteMany({ where: { orgId: fixtures.orgId } });
  });
  afterEach(() => {
    for (const name of LIMIT_VARS) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    if (savedKey === undefined) delete process.env.WRITING_GEMINI_API_KEY;
    else process.env.WRITING_GEMINI_API_KEY = savedKey;
    if (!prisma) return;
    const subjects = ids.map((id) => `product:${id}`);
    await prisma.assistAsk.deleteMany({ where: { orgId: fixtures.orgId } });
    await prisma.writing.deleteMany({ where: { subjectKey: { in: subjects } } });
    await prisma.productMeasure.deleteMany({ where: { productId: { in: ids } } });
    await prisma.product.deleteMany({ where: { id: { in: ids } } });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: assetIds } } });
  });

  it("writes a SUGGESTION line naming the fields filled when the product has a chat, from the person who tapped, and none without one (listing-chat D9, A1)", async () => {
    const { chatService } = await import("@server/listing/chat/chat.service");
    const withChat = await draft({ price: 500 });
    await chatService.ensure(fixtures.orgId, withChat.id);
    const withoutChat = await draft({ price: 500 });
    const result = await ask(withChat.id, { actor: { userId: fixtures.userId, team: false } } as never);
    const line = await prisma.chatMessage.findFirstOrThrow({ where: { chat: { productId: withChat.id }, kind: "SUGGESTION" } });
    expect(line).toMatchObject({ authorKind: "SHOP", authorId: fixtures.userId });
    expect([...line.facts].sort()).toEqual([...result.applied].sort());
    await ask(withoutChat.id);
    expect(await prisma.chatMessage.count({ where: { chat: { productId: withoutChat.id } } })).toBe(0);
    // A replay applies nothing and says nothing again.
    await ask(withChat.id, { askId: result.askId } as never);
    expect(await prisma.chatMessage.count({ where: { chat: { productId: withChat.id }, kind: "SUGGESTION" } })).toBe(1);
  });

  it("fills a draft's empty fields, marks them, leaves the rest, and records the ask (spec A3, A7, A14)", async () => {
    const made = await draft({ price: 500, weight: 0.3 });
    const before = await row(made.id);
    const result = await ask(made.id);
    expect(result).toMatchObject({ status: "written", replayed: false, onSale: false, askedOnProduct: 1 });
    expect(result.applied.sort()).toEqual(["categoryId", "description", "keyFeatures"]);
    const after = await row(made.id);
    expect(after).toMatchObject({ description: "A blue kurta in soft cotton.", categoryId: leaf, price: before.price, weight: 0.3, version: made.version });
    expect(after.name).toMatch(new RegExp(`^${PREFIX}`));
    expect(after.suggestionMarks).toMatchObject({ description: result.writingId, categoryId: result.writingId });
    expect(result.offers.name).toBe("Blue cotton kurta");
    expect(await prisma.assistAsk.findUnique({ where: { askId: result.askId } })).toMatchObject({ countedAsNew: true, attempt: 1, status: "written", writingId: result.writingId });
    expect(await prisma.productMeasure.findUnique({ where: { productId: made.id } })).toMatchObject({ suggestionAsked: true, suggestionApplied: true });
  });

  it("reads only the product's own photographs, in gallery order, and takes none from the request (spec A7; Q35)", async () => {
    const made = await draft({}, 2);
    const own = (await prisma.productMedia.findMany({ where: { productId: made.id }, orderBy: { position: "asc" }, select: { assetId: true } })).map((m) => m.assetId);
    await ask(made.id);
    expect(readImage.mock.calls.map((c) => c[0])).toEqual(own);
  });

  it("an ask id already seen answers from what was stored: one call, one count (Q36, hazard H3)", async () => {
    const made = await draft();
    const askId = uuid();
    const first = await ask(made.id, { askId });
    const again = await ask(made.id, { askId });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(again).toMatchObject({ replayed: true, status: "written", writingId: first.writingId, applied: first.applied, askedOnProduct: 1 });
    expect(await prisma.assistAsk.count({ where: { orgId: fixtures.orgId } })).toBe(1);
  });

  it("a replay is answered before any check, so a retry after the switch went off still gets its result (Q36)", async () => {
    const made = await draft();
    const askId = uuid();
    const first = await ask(made.id, { askId });
    await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: false } });
    try {
      expect(await ask(made.id, { askId })).toMatchObject({ replayed: true, writingId: first.writingId });
    } finally {
      await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: true } });
    }
  });

  it("a refused ask id retried is refused again with its reason, not counted or called (Q36; D9)", async () => {
    process.env.SHOP_DAILY_PRODUCTS = "0";
    const made = await draft();
    const askId = uuid();
    await refusedWith(ask(made.id, { askId }));
    const again = await refusedWith(ask(made.id, { askId }));
    expect(again).toMatchObject({ status: 429, details: [{ path: "reason", message: "SHOP_DAY" }] });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await prisma.assistAsk.count({ where: { orgId: fixtures.orgId } })).toBe(1);
  });

  it("a replay of an ask whose photos changed hands out no reply, and one still running is told to wait (Q34, Q36)", async () => {
    const made = await draft({}, 2);
    fetchMock.mockImplementation(async () => {
      const [, second] = await prisma.productMedia.findMany({ where: { productId: made.id }, orderBy: { position: "asc" }, select: { id: true } });
      await prisma.productMedia.delete({ where: { id: second!.id } });
      return gemini(REPLY());
    });
    const askId = uuid();
    await ask(made.id, { askId });
    expect(await ask(made.id, { askId })).toMatchObject({ replayed: true, status: "photos_changed", writingId: null, offers: {} });
    const running = uuid();
    await prisma.assistAsk.create({ data: { askId: running, orgId: fixtures.orgId, subjectKey: `product:${made.id}`, attempt: 9, countedAsNew: false } });
    expect((await refusedWith(ask(made.id, { askId: running }))).details).toEqual([{ path: "reason", message: "ASK_IN_PROGRESS" }]);
  });

  it("a save of a product on sale that leaves out key features does not count them cleared (D17)", async () => {
    const made = await draft({ description: "Cotton", price: 899, categoryId: fixtures.categoryId, weight: 0.4, stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }] });
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    const result = await ask(made.id);
    const onSale = await row(made.id);
    await products.updateProduct(made.id, {
      name: onSale.name!, price: 899, orgId: fixtures.orgId, categoryId: fixtures.categoryId, weight: 0.4,
      media: (await prisma.productMedia.findMany({ where: { productId: made.id }, orderBy: { position: "asc" } })).map((m) => ({ kind: m.kind, ref: m.ref, isThumbnail: m.isThumbnail })),
      stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }], seenVersion: onSale.version, description: result.offers.description!,
      suggestionMarks: { description: result.writingId!, keyFeatures: result.writingId! },
    } as never, me());
    expect(await prisma.productMeasure.findUnique({ where: { productId: made.id } })).toMatchObject({ suggestedKept: 1, suggestedCleared: 0 });
  });

  it("an ask id from another product is refused, not replayed (Q36)", async () => {
    const [a, b] = [await draft(), await draft()];
    const askId = uuid();
    await ask(a.id, { askId });
    const error = await refusedWith(ask(b.id, { askId }));
    expect(error.details).toEqual([{ path: "reason", message: "ASK_NOT_THIS_PRODUCT" }]);
  });

  it("three asks on one product count as one, and the fourth as another (spec A10; Q31)", async () => {
    const made = await draft();
    for (let i = 0; i < 4; i++) await ask(made.id);
    const rows = await prisma.assistAsk.findMany({ where: { orgId: fixtures.orgId }, orderBy: { attempt: "asc" }, select: { attempt: true, countedAsNew: true } });
    expect(rows).toEqual([{ attempt: 1, countedAsNew: true }, { attempt: 2, countedAsNew: false }, { attempt: 3, countedAsNew: false }, { attempt: 4, countedAsNew: true }]);
    expect((await assist.usage(fixtures.orgId)).today).toBe(2);
  });

  it("at the daily count a new product is refused and recorded, while a counted product may ask again (spec A10; Q32; D9)", async () => {
    process.env.SHOP_DAILY_PRODUCTS = "1";
    const [a, b] = [await draft(), await draft()];
    await ask(a.id);
    const error = await refusedWith(ask(b.id));
    expect(error).toMatchObject({ status: 429, details: [{ path: "reason", message: "SHOP_DAY" }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await prisma.assistAsk.count({ where: { orgId: fixtures.orgId, refusedFor: "SHOP_DAY" } })).toBe(1);
    await ask(a.id);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // The refused ask is not one of b's three.
    expect(await prisma.assistAsk.count({ where: { subjectKey: `product:${b.id}`, refusedFor: null } })).toBe(0);
  });

  it("the shop's money and the platform's switch refuse with their reasons, with no call (spec A10, A11)", async () => {
    const made = await draft();
    process.env.SHOP_MONTHLY_PAISE = "0";
    expect((await refusedWith(ask(made.id))).details).toEqual([{ path: "reason", message: "SHOP_MONEY" }]);
    delete process.env.SHOP_MONTHLY_PAISE;
    process.env.AI_LISTING_ENABLED = "off";
    expect((await refusedWith(ask(made.id))).details).toEqual([{ path: "reason", message: "PLATFORM_OFF" }]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await assist.usage(fixtures.orgId)).standing).toMatchObject({ reason: "PLATFORM_OFF" });
  });

  it("a shop with the feature off is refused before anything is reserved, whichever route reached it (spec A11; Q37)", async () => {
    const made = await draft();
    await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: false } });
    try {
      expect((await refusedWith(ask(made.id))).details).toEqual([{ path: "reason", message: "FEATURE_OFF" }]);
      expect((await assist.usage(fixtures.orgId)).standing).toMatchObject({ reason: "FEATURE_OFF" });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      await prisma.orgFeature.updateMany({ where: { orgId: fixtures.orgId, feature: "ai_listing" }, data: { enabled: true } });
    }
  });

  it("a product with no photograph asks for one (spec A13)", async () => {
    const made = await products.createDraft(fixtures.orgId, { name: `${PREFIX}${stamp}-bare` } as never, me());
    ids.push(made.id);
    expect((await refusedWith(ask(made.id))).details).toEqual([{ path: "reason", message: "NO_PHOTO" }]);
    expect(await prisma.assistAsk.count({ where: { orgId: fixtures.orgId } })).toBe(0);
  });

  it("another shop's product is not found, and nothing is reserved (Q35)", async () => {
    const made = await draft();
    await expect(ask(made.id, { orgId: fixtures.otherOrgId })).rejects.toMatchObject({ status: 404 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a provider that refuses a photo ends the ask, and no other model is tried (spec A12)", async () => {
    const made = await draft();
    fetchMock.mockImplementation(async () => gemini({}, "SAFETY"));
    const result = await ask(made.id);
    expect(result).toMatchObject({ status: "photo_refused", applied: [], writingId: null });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await row(made.id)).toMatchObject({ description: null, suggestionMarks: {} });
  });

  it("a call the device stops waiting for is UNKNOWN, counted, and changes nothing (spec A6; Q29)", async () => {
    const made = await draft();
    const controller = new AbortController();
    fetchMock.mockImplementation((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
      setTimeout(() => controller.abort(), 20);
    }));
    const result = await ask(made.id, { signal: controller.signal });
    expect(result).toMatchObject({ status: "unavailable", applied: [] });
    expect(await row(made.id)).toMatchObject({ description: null, suggestionMarks: {} });
    const [only] = await prisma.assistAsk.findMany({ where: { orgId: fixtures.orgId } });
    expect(only).toMatchObject({ countedAsNew: true, status: "unavailable" });
    expect((await prisma.writing.findUniqueOrThrow({ where: { id: only!.writingId! } })).state).toBe("UNKNOWN");
  });

  it("a reply that arrives after the apply deadline is offered and applies nothing (spec A6; D8, H2)", async () => {
    const made = await draft();
    const result = await ask(made.id, { arrivedAt: Date.now() - 12_000 });
    expect(result).toMatchObject({ status: "written", applied: [] });
    expect(result.offers.description).toBeTruthy();
    expect(await row(made.id)).toMatchObject({ description: null, suggestionMarks: {} });
  });

  it("a photo removed while it was written means the reply is not used (Q34)", async () => {
    const made = await draft({}, 2);
    fetchMock.mockImplementation(async () => {
      const [, second] = await prisma.productMedia.findMany({ where: { productId: made.id }, orderBy: { position: "asc" }, select: { id: true } });
      await prisma.productMedia.delete({ where: { id: second!.id } });
      return gemini(REPLY());
    });
    const result = await ask(made.id);
    expect(result).toMatchObject({ status: "photos_changed", applied: [], offers: {} });
    expect(await row(made.id)).toMatchObject({ description: null });
  });

  it("a product on sale is offered the reply and changed in nothing on the server (spec A5; Q9, Q30)", async () => {
    const made = await draft({ description: "Cotton", price: 899, categoryId: fixtures.categoryId, weight: 0.4, stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }] });
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    const before = await row(made.id);
    const result = await ask(made.id);
    expect(result).toMatchObject({ status: "written", onSale: true, applied: [] });
    expect(result.offers.name).toBeTruthy();
    expect(await row(made.id)).toEqual(before);
  });

  it("the questions come with the result, at most three, and the usage left (spec A8; D16.6)", async () => {
    const made = await draft();
    const result = await ask(made.id);
    expect(result.questions.length).toBeLessThanOrEqual(3);
    expect(result.questionsTotal).toBeGreaterThanOrEqual(result.questions.length);
    expect(result.usage).toMatchObject({ dailyLimit: 50, monthlyLimit: 150, today: 1 });
  });

  it("a suggested category outside our leaf categories is dropped, never applied (spec A8)", async () => {
    const made = await draft();
    fetchMock.mockImplementation(async () => gemini({ ...REPLY(), categoryId: "not-a-category" }));
    const result = await ask(made.id);
    expect(result.dropped).toEqual(["categoryId"]);
    expect(result.applied).not.toContain("categoryId");
    expect((await row(made.id)).categoryId).toBeNull();
  });

  it("two suggested fields kept and one edited count as 2 kept, 1 edited, 0 cleared at Put on sale (spec A14; R16, D17)", async () => {
    const made = await draft({ price: 899, weight: 0.4, stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }] });
    const result = await ask(made.id);
    expect(result.applied.sort()).toEqual(["categoryId", "description", "keyFeatures"]);
    await products.saveDraft(made.id, fixtures.orgId, { seenVersion: made.version, keyFeatures: ["My own point"] }, me());
    const current = await row(made.id);
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: current.version }, me());
    expect(await prisma.productMeasure.findUnique({ where: { productId: made.id } })).toMatchObject({ suggestedKept: 2, suggestedEdited: 1, suggestedCleared: 0 });
  });

  it("a cleared suggested field counts as cleared, once (spec A14; D17)", async () => {
    const made = await draft({ price: 899, weight: 0.4, categoryId: fixtures.categoryId, stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }] });
    await ask(made.id);
    await products.saveDraft(made.id, fixtures.orgId, { seenVersion: made.version, keyFeatures: [] }, me());
    const current = await row(made.id);
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: current.version }, me());
    const measure = await prisma.productMeasure.findUniqueOrThrow({ where: { productId: made.id } });
    expect(measure).toMatchObject({ suggestedKept: 1, suggestedEdited: 0, suggestedCleared: 1 });
    expect(measure.suggestionOutcomeAt).not.toBeNull();
  });

  it("the outcome is counted once: a later save carrying marks does not move it (D17)", async () => {
    const made = await draft({ price: 899, weight: 0.4, stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }] });
    const result = await ask(made.id);
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    const counted = await prisma.productMeasure.findUniqueOrThrow({ where: { productId: made.id } });
    expect(counted).toMatchObject({ suggestedKept: 3, suggestedEdited: 0 });
    const onSale = await row(made.id);
    await products.updateProduct(made.id, {
      name: onSale.name!, description: "Rewritten", price: 899, orgId: fixtures.orgId, categoryId: onSale.categoryId!, weight: 0.4,
      media: (await prisma.productMedia.findMany({ where: { productId: made.id }, orderBy: { position: "asc" } })).map((m) => ({ kind: m.kind, ref: m.ref, isThumbnail: m.isThumbnail })),
      stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }], keyFeatures: onSale.keyFeatures, seenVersion: onSale.version,
      suggestionMarks: { description: result.writingId! },
    } as never, me());
    const later = await prisma.productMeasure.findUniqueOrThrow({ where: { productId: made.id } });
    expect(later).toMatchObject({ suggestedKept: 3, suggestedEdited: 0, suggestedCleared: 0 });
    expect(later.suggestionOutcomeAt).toEqual(counted.suggestionOutcomeAt);
  });

  it("a product no suggestion touched has no outcome counted (D17)", async () => {
    const made = await draft({ description: "Mine", price: 899, categoryId: fixtures.categoryId, weight: 0.4, stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }] });
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    expect(await prisma.productMeasure.findUnique({ where: { productId: made.id } })).toMatchObject({ suggestedKept: 0, suggestionOutcomeAt: null });
  });

  it("a save of a product on sale that carries marks counts the outcome from them (spec A14; D17)", async () => {
    const made = await draft({ description: "Cotton", price: 899, categoryId: fixtures.categoryId, weight: 0.4, stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }] });
    await products.putOnSale(made.id, fixtures.orgId, { seenVersion: made.version }, me());
    const result = await ask(made.id);
    const onSale = await row(made.id);
    await products.updateProduct(made.id, {
      name: onSale.name!, description: result.offers.description!, price: 899, orgId: fixtures.orgId, categoryId: fixtures.categoryId, weight: 0.4,
      media: (await prisma.productMedia.findMany({ where: { productId: made.id }, orderBy: { position: "asc" } })).map((m) => ({ kind: m.kind, ref: m.ref, isThumbnail: m.isThumbnail })),
      stockLocations: [{ orgAddressId: fixtures.orgAddressId, quantity: 0 }], keyFeatures: ["Mine"], seenVersion: onSale.version,
      suggestionMarks: { description: result.writingId!, keyFeatures: result.writingId! },
    } as never, me());
    expect(await prisma.productMeasure.findUnique({ where: { productId: made.id } })).toMatchObject({ suggestedKept: 1, suggestedEdited: 1, suggestedCleared: 0 });
  });

  it("the team's twin asks for the product's own shop (Q37)", async () => {
    const { productTeamService } = await import("@server/catalog/product-team.service");
    const made = await draft();
    expect(await productTeamService.shopOf(made.id)).toBe(fixtures.orgId);
    await expect(productTeamService.shopOf("no-such-product")).rejects.toMatchObject({ status: 404 });
  });
});
