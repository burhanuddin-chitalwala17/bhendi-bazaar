/**
 * bulk-photo-drop U4 (D7 to D9, D11): a question asked across products is one card and one apply through the draft save (A6),
 * undone product by product, a skip writes nothing, "Other" is read by the model against the closed list, a price for a
 * selection is confirmed and puts nothing on sale (A7), a selection is put on sale product by product (A8), and the saved
 * query answers the batch's minutes (A13). The provider is stubbed: nothing reaches a network.
 */
import "dotenv/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureFixtures, grantAllFeatures, isDisposableDb } from "../helpers/test-db";
import { makeDraft } from "../helpers/draft-fixture";

vi.mock("@server/content/generation/exchange-rate", () => ({
  rateFor: vi.fn(async () => ({ day: new Date("2026-12-15T00:00:00Z"), paisePerUsd: 9_500 })),
}));

const gemini = (body: object) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 20, thoughtsTokenCount: 10 } }));
const PHOTO = "https://placehold.co/600x600";

describe.skipIf(!isDisposableDb)("answering and selling across a batch's products (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let answers: typeof import("@server/listing/bulk/answer.service").answerService;
  let reading: typeof import("@server/listing/bulk/answer-read.service").answerReadService;
  let values: typeof import("@server/listing/bulk/values.service").valuesService;
  let sale: typeof import("@server/listing/bulk/sale.service").saleService;
  let batches: typeof import("@server/listing/bulk/batch.service").batchService;
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;
  const fetchMock = vi.fn();
  const stamp = Date.now().toString(36);
  const typeKey = `bulk-u4-${stamp}`;
  const savedKey = process.env.WRITING_GEMINI_API_KEY;
  let categoryId = "";
  let wasEnabled: boolean | null = null;
  const orgs: string[] = [];
  const productIds: string[] = [];
  const me = () => fixtures.userId;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ answerService: answers } = await import("@server/listing/bulk/answer.service"));
    ({ answerReadService: reading } = await import("@server/listing/bulk/answer-read.service"));
    ({ valuesService: values } = await import("@server/listing/bulk/values.service"));
    ({ saleService: sale } = await import("@server/listing/bulk/sale.service"));
    ({ batchService: batches } = await import("@server/listing/bulk/batch.service"));
    fixtures = await ensureFixtures();
    orgs.push(fixtures.orgId, fixtures.otherOrgId);
    // A type that asks Material and Pattern, on the fixture category, so every draft of this suite is asked the same two.
    await prisma.productType.create({ data: { key: typeKey, label: "Bulk U4 (test)", facts: ["material", "pattern"], measures: [], variantAxis: [], kinds: [], factLabels: {}, labelFrom: [] } });
    // Its own category, so a suite running beside this one never meets the type.
    categoryId = (await prisma.category.create({ data: { slug: `bulk-u4-${stamp}`, name: `Bulk U4 ${stamp}`, description: "test", heroImage: "/images/test.jpg", productType: typeKey } })).id;
    // Facts are asked only where a channel requires them: Flipkart, enabled for the shop, calls both compulsory.
    const { channelMapRepository: maps } = await import("@server/listing/channel-map.repository");
    const { orgChannelRepository: channels } = await import("@server/listing/org-channel.repository");
    const checkedOn = new Date("2026-12-01");
    await maps.setCategory({ channel: "flipkart", productType: typeKey, kind: null, theirCategory: `${typeKey}/node`, fit: "EXACT", checkedOn });
    for (const [fact, theirAttribute] of [["material", "Fabric"], ["pattern", "Pattern"]] as const) {
      await maps.setAttribute({ channel: "flipkart", theirCategory: `${typeKey}/node`, fact, theirAttribute, required: true, checkedOn });
    }
    wasEnabled = (await prisma.orgChannel.findFirst({ where: { orgId: fixtures.orgId, channel: "flipkart" }, select: { enabled: true } }))?.enabled ?? null;
    await channels.set(fixtures.orgId, "flipkart", true);
    process.env.WRITING_GEMINI_API_KEY = "test-key";
    vi.stubGlobal("fetch", fetchMock);
  });
  beforeEach(async () => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => gemini({ answers: ["silk"] }));
    await wipe();
    await grantAllFeatures(orgs);
  });
  afterEach(() => {
    delete process.env.SHOP_MONTHLY_PAISE;
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    if (savedKey === undefined) delete process.env.WRITING_GEMINI_API_KEY;
    else process.env.WRITING_GEMINI_API_KEY = savedKey;
    if (!prisma) return;
    await wipe();
    await prisma.channelAttributeMap.deleteMany({ where: { theirCategory: `${typeKey}/node` } });
    await prisma.channelCategoryMap.deleteMany({ where: { productType: typeKey } });
    if (wasEnabled === null) await prisma.orgChannel.deleteMany({ where: { orgId: fixtures.orgId, channel: "flipkart" } });
    else await prisma.orgChannel.updateMany({ where: { orgId: fixtures.orgId, channel: "flipkart" }, data: { enabled: wasEnabled } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.productType.deleteMany({ where: { key: typeKey } });
  });

  async function wipe() {
    const mine = await prisma.listingBatch.findMany({ where: { orgId: { in: orgs } }, select: { id: true } });
    await prisma.writing.deleteMany({ where: { subjectKey: { in: mine.map((b) => `batch:${b.id}`) } } });
    await prisma.listingBatch.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.promotionTarget.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productMeasure.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    productIds.length = 0;
  }

  type Make = { name?: string; complete?: boolean; facts?: Record<string, { value: string; origin: string }> };
  /** A queue (state QUEUE) of drafts, one group each; a complete one holds the sale minimum. */
  async function queue(drafts: Make[], orgId = fixtures.orgId, extra: { familyKey?: (i: number) => string | null } = {}) {
    await prisma.listingBatch.updateMany({ where: { orgId, closedAt: null }, data: { closedAt: new Date(), state: "CLOSED" } });
    const batch = await prisma.listingBatch.create({ data: { orgId, state: "QUEUE" } });
    const made: string[] = [];
    for (const [i, d] of drafts.entries()) {
      const product = await makeDraft(orgId, {
        categoryId, thumbnail: PHOTO, name: d.name ?? `u4 ${stamp} ${i}`,
        ...(d.complete ? { description: "Soft cotton", price: 89_900, weight: 0.4 } : {}),
      });
      productIds.push(product.id);
      made.push(product.id);
      if (d.complete) await prisma.productStock.create({ data: { productId: product.id, orgAddressId: fixtures.orgAddressId, quantity: 5 } });
      if (d.facts) {
        const { setAnswers } = await import("../helpers/test-db");
        await setAnswers(product.id, { facts: d.facts, measurements: {} });
      }
      await prisma.listingBatchGroup.create({ data: { batchId: batch.id, position: i, label: `g${i}`, productId: product.id, suggestion: "DONE", familyKey: extra.familyKey?.(i) ?? null } });
    }
    return { id: batch.id, orgId, productIds: made };
  }
  const versionOf = async (id: string) => (await prisma.product.findUniqueOrThrow({ where: { id }, select: { version: true } })).version;
  const sel = async (ids: string[]) => Promise.all(ids.map(async (productId) => ({ productId, seenVersion: await versionOf(productId) })));
  const current = async (b: { orgId: string }) => {
    const out = await batches.current(b.orgId);
    if (!("batch" in out) || out.batch === null) throw new Error("no batch");
    return out.batch;
  };
  const factsOf = async (id: string) => (await import("../helpers/test-db")).answersOf(id).then((a) => a.facts as Record<string, { value: string; origin: string } | undefined>);

  it("a fabric question for 5 kurtas is one card listing all 5; each product's own questions show on its row (spec A6, A9)", async () => {
    const b = await queue(Array.from({ length: 5 }, () => ({})));
    const read = await current(b);
    const material = read.questionCards.find((c) => c.key === "material");
    expect(material?.products).toHaveLength(5);
    expect(material?.options.map((o) => o.key)).toContain("cotton");
    expect(read.rows.every((r) => r.questions.map((q) => q.key).includes("material"))).toBe(true);
    expect(read.rows[0]!.questions[0]).not.toHaveProperty("options");
    expect(read.valueCards.map((c) => c.field).sort()).toEqual(["price", "stock", "weight"]);
  });

  it("'Apply to these' with 4 of 5 ticked changes 4, and Undo restores all 4 (spec A6, D7, Q10)", async () => {
    const b = await queue(Array.from({ length: 5 }, () => ({})));
    const ticked = b.productIds.slice(0, 4);
    const result = await answers.apply(b.orgId, me(), b.id, "material", "cotton", await sel(ticked));
    expect(result.applied).toBe(4);
    for (const id of ticked) expect(await factsOf(id)).toMatchObject({ material: { value: "cotton", origin: "product" } });
    expect((await factsOf(b.productIds[4]!)).material).toBeUndefined();

    const after = await current(b);
    expect(after.lastApply).toMatchObject({ id: result.answerId, factKey: "material", changed: 4 });
    // The card now lists only the product still asked; one product alone is no card.
    expect(after.questionCards.find((c) => c.key === "material")).toBeUndefined();
    expect(after.version).toBe(result.version);

    const undone = await answers.undo(b.orgId, me(), b.id, result.answerId!);
    expect(undone.undone).toBe(4);
    for (const id of ticked) expect((await factsOf(id)).material).toBeUndefined();
    expect((await current(b)).lastApply).toBeNull();
    await expect(answers.undo(b.orgId, me(), b.id, result.answerId!)).rejects.toThrow(/nothing to undo/i);
  });

  it("two Undo taps at once restore once: exactly one wins (spec Q10)", async () => {
    const b = await queue([{}, {}]);
    const result = await answers.apply(b.orgId, me(), b.id, "material", "cotton", await sel(b.productIds));
    const both = await Promise.allSettled([answers.undo(b.orgId, me(), b.id, result.answerId!), answers.undo(b.orgId, me(), b.id, result.answerId!)]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const id of b.productIds) expect((await factsOf(id)).material).toBeUndefined();
  });

  it("Undo leaves an answer the shop already gave alone, and reports one changed since without touching it (spec A6, H4)", async () => {
    const b = await queue([{ facts: { material: { value: "silk", origin: "product" } } }, {}, {}]);
    const applied = await answers.apply(b.orgId, me(), b.id, "pattern", "abstract", await sel(b.productIds));
    expect(applied.applied).toBe(3);
    const second = await answers.apply(b.orgId, me(), b.id, "material", "cotton", await sel(b.productIds));
    // The first product already answered Material itself, so the question is not asked of it and it is not written.
    expect(second.applied).toBe(2);
    expect(second.products[0]).toMatchObject({ status: "refused", reason: "notAsked" });
    // Only the newest apply is undoable.
    await expect(answers.undo(b.orgId, me(), b.id, applied.answerId!)).rejects.toThrow(/nothing to undo/i);
    // One product is edited elsewhere after the apply: its version moved.
    await prisma.product.update({ where: { id: b.productIds[2]! }, data: { name: "Edited elsewhere", version: { increment: 1 } } });
    const undone = await answers.undo(b.orgId, me(), b.id, second.answerId!);
    expect(undone.undone).toBe(1);
    expect(undone.products.find((p) => p.productId === b.productIds[2])).toMatchObject({ status: "refused", reason: "changed" });
    expect(await factsOf(b.productIds[0]!)).toMatchObject({ material: { value: "silk", origin: "product" } });
    expect((await factsOf(b.productIds[1]!)).material).toBeUndefined();
    expect((await factsOf(b.productIds[2]!)).material?.value).toBe("cotton");
  });

  it("a product changed elsewhere is refused and the others still change; a product on sale is never written (spec D7, H4)", async () => {
    const b = await queue([{}, {}, { complete: true }]);
    const seen = await sel(b.productIds);
    await prisma.product.update({ where: { id: b.productIds[0]! }, data: { name: "Edited elsewhere", version: { increment: 1 } } });
    await prisma.product.update({ where: { id: b.productIds[2]! }, data: { slug: `u4-${stamp}-sale`, putOnSaleAt: new Date(), version: { increment: 1 } } });
    const result = await answers.apply(b.orgId, me(), b.id, "material", "cotton", seen);
    expect(result.applied).toBe(1);
    expect(result.products.map((p) => (p.status === "refused" ? p.reason : "applied"))).toEqual(["changed", "applied", "changed"]);
    expect((await factsOf(b.productIds[0]!)).material).toBeUndefined();
    expect((await factsOf(b.productIds[2]!)).material).toBeUndefined();
  });

  it("an apply returns each product's new version, and a price straight after succeeds (spec D7)", async () => {
    const b = await queue([{}, {}]);
    const result = await answers.apply(b.orgId, me(), b.id, "material", "cotton", await sel(b.productIds));
    const versions = result.products.flatMap((p) => (p.status === "applied" ? [{ productId: p.productId, seenVersion: p.version }] : []));
    expect(versions.map((v) => v.seenVersion)).toEqual(await Promise.all(b.productIds.map(versionOf)));
    const priced = await values.set(b.orgId, me(), b.id, { field: "price", amount: 899, products: versions });
    expect(priced).toMatchObject({ status: "done", applied: 2 });
  });

  it("an answer that is not one of the question's permitted answers, or not asked of the product, changes nothing (spec D7)", async () => {
    const b = await queue([{}, {}]);
    const bad = await answers.apply(b.orgId, me(), b.id, "material", "unobtainium", await sel(b.productIds));
    expect(bad.applied).toBe(0);
    expect(bad.products.every((p) => p.status === "refused" && p.reason === "invalid")).toBe(true);
    const notAsked = await answers.apply(b.orgId, me(), b.id, "closure", "zip", await sel(b.productIds));
    expect(notAsked.products.every((p) => p.status === "refused" && p.reason === "notAsked")).toBe(true);
    expect(bad.answerId).toBeNull();
  });

  it("another shop's batch or product is never reached by naming its id (spec D7)", async () => {
    const mine = await queue([{}, {}]);
    const theirs = await queue([{}, {}], fixtures.otherOrgId);
    await expect(answers.apply(mine.orgId, me(), theirs.id, "material", "cotton", await sel(theirs.productIds))).rejects.toThrow(/not found/i);
    await expect(answers.apply(mine.orgId, me(), mine.id, "material", "cotton", await sel(theirs.productIds))).rejects.toThrow(/not in this batch/i);
    expect((await factsOf(theirs.productIds[0]!)).material).toBeUndefined();
  });

  it("'Not sure' writes nothing to any product and takes the card off the queue for them, their own question staying open (spec D7)", async () => {
    const b = await queue([{}, {}, {}]);
    const versions = await Promise.all(b.productIds.map(versionOf));
    const skipped = await answers.skip(b.orgId, b.id, "material", b.productIds.slice(0, 2));
    expect(await Promise.all(b.productIds.map(versionOf))).toEqual(versions);
    expect((await factsOf(b.productIds[0]!)).material).toBeUndefined();
    const after = await current(b);
    expect(after.version).toBe(skipped.version);
    expect(after.questionCards.find((c) => c.key === "material")).toBeUndefined();
    expect(after.rows[0]!.questions.map((q) => q.key)).toContain("material");
    expect(after.lastApply).toBeNull();
  });

  it("'Other' is read against the closed list: one match, none, or a call refused by the shop's money (spec D7, Q17)", async () => {
    const b = await queue([{}, {}]);
    const call = () => reading.read(b.orgId, b.id, "material", "reshmi", new AbortController().signal);
    expect(await call()).toEqual({ match: { key: "silk", label: "Silk" } });
    const sent = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body)) as { contents: Array<{ parts: Array<{ text?: string }> }>; service_tier?: string };
    expect(sent.service_tier).toBeUndefined();
    expect(sent.contents[0]!.parts.some((p) => p.text?.includes("silk: Silk"))).toBe(true);
    expect(sent.contents[0]!.parts.some((p) => p.text?.includes("reshmi"))).toBe(true);
    // Counted in money against the batch, never as a product.
    expect(await prisma.writing.count({ where: { subjectKey: `batch:${b.id}`, purpose: "answer_read" } })).toBe(1);
    expect(await prisma.assistAsk.count({ where: { orgId: b.orgId, subjectKey: { startsWith: "batch:" } } })).toBe(0);

    fetchMock.mockImplementation(async () => gemini({ answers: [] }));
    expect(await call()).toEqual({ match: null });
    fetchMock.mockImplementation(async () => gemini({ answers: ["silk", "cotton"] }));
    expect(await call()).toEqual({ match: null });

    process.env.SHOP_MONTHLY_PAISE = "0";
    fetchMock.mockClear();
    await expect(call()).rejects.toThrow(/paused/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("'Other' fails for a fact with no list, an unknown fact and another shop's batch; chips need no feature (spec D7, D12)", async () => {
    const b = await queue([{}, {}]);
    await expect(reading.read(b.orgId, b.id, "packQuantity", "3", new AbortController().signal)).rejects.toThrow(/picking from its list/i);
    await expect(reading.read(b.orgId, b.id, "nonsense", "x", new AbortController().signal)).rejects.toThrow(/picking from its list/i);
    await expect(reading.read(fixtures.otherOrgId, b.id, "material", "x", new AbortController().signal)).rejects.toThrow(/not found/i);
    // The model call's route is AI listing; the apply is not, so with the feature off a chip still works.
    await prisma.orgFeature.deleteMany({ where: { orgId: { in: orgs } } });
    expect((await answers.apply(b.orgId, me(), b.id, "material", "cotton", await sel(b.productIds))).applied).toBe(2);
  });

  it("'Same price for all' on 3 colours confirms and writes ₹899 each, and nothing is put on sale (spec A7, D8)", async () => {
    const b = await queue([{}, {}, {}], fixtures.orgId, { familyKey: () => "block" });
    const result = await values.set(b.orgId, me(), b.id, { field: "price", amount: 899, products: await sel(b.productIds) });
    expect(result).toMatchObject({ status: "done", applied: 3 });
    const rows = await prisma.product.findMany({ where: { id: { in: b.productIds } }, select: { price: true, putOnSaleAt: true, slug: true } });
    expect(rows.every((r) => r.price === 89_900 && r.putOnSaleAt === null && r.slug === null)).toBe(true);
    expect((await current(b)).summary.onSale).toBe(0);
  });

  it("a price far outside the category's usual asks to type it again and writes nothing until confirmed (spec A7, D8, Q18)", async () => {
    const b = await queue([{}, {}]);
    const before = await Promise.all(b.productIds.map(versionOf));
    const asked = await values.set(b.orgId, me(), b.id, { field: "price", amount: 2_000_000, products: await sel(b.productIds) });
    expect(asked).toMatchObject({ status: "unusual", field: "price" });
    expect(await Promise.all(b.productIds.map(versionOf))).toEqual(before);
    const typedAgain = await values.set(b.orgId, me(), b.id, { field: "price", amount: 2_000_000, confirmUnusual: true, products: await sel(b.productIds) });
    expect(typedAgain).toMatchObject({ status: "done", applied: 2 });
  });

  it("stock goes through the draft's stock row at the chosen location; a shop with no location is told; weight and MRP are written as typed (spec D8, Q15)", async () => {
    const b = await queue([{}, {}]);
    const stock = await values.set(b.orgId, me(), b.id, { field: "stock", amount: 12, locationId: fixtures.orgAddressId, products: await sel(b.productIds) });
    expect(stock).toMatchObject({ status: "done", applied: 2 });
    expect((await prisma.productStock.findMany({ where: { productId: { in: b.productIds } } })).map((s) => s.quantity)).toEqual([12, 12]);
    expect(await values.set(b.orgId, me(), b.id, { field: "weight", amount: 0.35, products: await sel(b.productIds) })).toMatchObject({ applied: 2 });
    expect(await values.set(b.orgId, me(), b.id, { field: "mrp", amount: 999, products: await sel(b.productIds) })).toMatchObject({ applied: 2 });
    const row = await prisma.product.findUniqueOrThrow({ where: { id: b.productIds[0]! }, select: { weight: true, mrpPaise: true } });
    expect(row).toEqual({ weight: 0.35, mrpPaise: 99_900 });
    await expect(values.set(b.orgId, me(), b.id, { field: "stock", amount: 1, locationId: "not-mine", products: await sel(b.productIds) })).rejects.toThrow(/where the stock is kept/i);
  });

  it("putting 9 chosen products on sale with 6 complete puts 6 on sale and leaves 3 with what each needs (spec A8, D9, Q16)", async () => {
    const b = await queue([...Array.from({ length: 6 }, (_, i) => ({ complete: true, name: `u4 ${stamp} done ${i}` })), ...Array.from({ length: 3 }, (_, i) => ({ name: `u4 ${stamp} half ${i}` }))]);
    const result = await sale.putOnSale(b.orgId, me(), b.id, await sel(b.productIds));
    expect(result).toMatchObject({ onSale: 6, missing: 3, failed: 0, finished: false, state: "QUEUE" });
    expect(result.products.filter((p) => p.status === "missing").every((p) => p.status === "missing" && p.missing.includes("price"))).toBe(true);
    expect(await prisma.product.count({ where: { id: { in: b.productIds }, putOnSaleAt: { not: null } } })).toBe(6);
    const after = await current(b);
    expect(after.summary).toMatchObject({ onSale: 6, needs: 3 });
    expect(after.version).toBe(result.version);
  });

  it("one product's failure never undoes another's sale, and the batch is finished by the command that sells the last (spec D9, D1, Q16)", async () => {
    const b = await queue([{ complete: true }, { complete: true }, { complete: true }]);
    const seen = await sel(b.productIds);
    await prisma.product.update({ where: { id: b.productIds[1]! }, data: { name: "Edited elsewhere", version: { increment: 1 } } });
    const first = await sale.putOnSale(b.orgId, me(), b.id, seen);
    expect(first).toMatchObject({ onSale: 2, failed: 1, finished: false });
    expect(first.products[1]).toMatchObject({ status: "failed", reason: "changed" });
    const retry = await sale.putOnSale(b.orgId, me(), b.id, await sel([b.productIds[1]!]));
    expect(retry).toMatchObject({ onSale: 1, finished: true, state: "FINISHED" });
    expect((await prisma.listingBatch.findUniqueOrThrow({ where: { id: b.id } })).state).toBe("FINISHED");
  });

  it("a product put on sale elsewhere since the queue was read is reported, never sold twice (spec B7 Refused)", async () => {
    const b = await queue([{ complete: true }, { complete: true }]);
    const seen = await sel(b.productIds);
    await sale.putOnSale(b.orgId, me(), b.id, [seen[0]!]);
    const again = await sale.putOnSale(b.orgId, me(), b.id, seen);
    expect(again.products[0]).toMatchObject({ status: "failed", reason: "changed" });
    expect(again.onSale).toBe(1);
  });

  it("the saved query answers a batch's active minutes with its forms' minutes, products made and put on sale, and spend (spec A13, D11)", async () => {
    const b = await queue([{ complete: true }, { complete: true }, {}]);
    await prisma.listingBatch.update({ where: { id: b.id }, data: { activeSeconds: 600 } });
    for (const [i, id] of b.productIds.entries()) await prisma.productMeasure.create({ data: { productId: id, orgId: b.orgId, madeAs: "BULK", startedAt: new Date(), activeSeconds: 60 * (i + 1), putOnSaleAt: i < 2 ? new Date() : null } });
    await prisma.writing.create({ data: { idempotencyKey: `u4-${stamp}-sort`, purpose: "bulk_group", orgId: b.orgId, subjectKey: `batch:${b.id}`, attempt: 1, tier: "flex", promptVersion: "x", reservedPaise: 40, costPaise: 25, state: "DONE" } });
    await prisma.writing.create({ data: { idempotencyKey: `u4-${stamp}-sug`, purpose: "bulk_suggest", orgId: b.orgId, subjectKey: `product:${b.productIds[0]}`, attempt: 1, tier: "flex", promptVersion: "x", reservedPaise: 40, state: "RESERVED" } });
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync("queries/ai-listing-measures.sql", "utf8");
    const part = (from: string, to: string) => sql.slice(sql.indexOf(from), sql.indexOf(to)).replace(/^--.*$/gm, "").trim().replace(/;$/, "")
      .replace(/:window_start::timestamptz/g, "'2000-01-01'::timestamptz").replace(/:window_end::timestamptz/g, "'2100-01-01'::timestamptz");
    const m4 = part("-- M4", "-- M6 for bulk").split(/;\s*\n(?=WITH)/);
    const perBatch = await prisma.$queryRawUnsafe<Array<{ batch: string; active_minutes: string; made: bigint; put_on_sale: bigint; spend_paise: bigint }>>(m4[0]!);
    const mine = perBatch.find((r) => r.batch === b.id)!;
    // 10 minutes on the screen, plus 1 + 2 + 3 minutes in the forms.
    expect([Number(mine.active_minutes), Number(mine.made), Number(mine.put_on_sale), Number(mine.spend_paise)]).toEqual([16, 3, 2, 65]);
    const total = await prisma.$queryRawUnsafe<Array<{ batches: bigint; minutes_per_product_on_sale: string }>>(m4[1]!);
    expect(Number(total[0]!.batches)).toBeGreaterThanOrEqual(1);
    expect(Number(total[0]!.minutes_per_product_on_sale)).toBeGreaterThan(0);
  });

  it("a Drafts row says which batch made it, in the shop's own batches only (spec R14)", async () => {
    const b = await queue([{}]);
    const found = await batches.batchOf(b.orgId, b.productIds);
    expect(found.get(b.productIds[0]!)).toMatchObject({ batchId: b.id, open: true });
    expect((await batches.batchOf(fixtures.otherOrgId, b.productIds)).size).toBe(0);
  });
});
