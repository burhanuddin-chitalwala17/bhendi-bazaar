/**
 * A campaign's products against a real schema (whatsapp-campaigns R1, Q23; whatsapp-sending Q32): only products in the
 * shop's live WhatsApp catalogue go, as retailer ids in one multi-product section.
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { approveTemplate } from "../helpers/whatsapp-templates";
import { CAMPAIGN_PRODUCT_PAGE } from "@server/campaigns/campaign.types";

describe.skipIf(!isDisposableDb)("whatsapp campaign products (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let lists: typeof import("@server/audience/contact-list.service").contactListService;
  let campaigns: typeof import("@server/campaigns/campaign.service").campaignService;
  let runner: typeof import("@server/campaigns/campaign-run.service").campaignRunService;
  let sender: typeof import("@server/campaigns/whatsapp-send.service").whatsAppSendService;
  let delivery: typeof import("@server/campaigns/whatsapp-delivery.service").whatsAppDelivery;
  let channelsPort: typeof import("@server/channels/whatsapp-port.service");
  let fixtures: Awaited<ReturnType<typeof ensureFixtures>>;

  const stamp = `wp${Date.now().toString(36)}`;
  const PRODUCTS_TEMPLATE = `bb_products_${stamp}`;
  const PLAIN_TEMPLATE = `bb_plain_${stamp}`;
  let shop: string;
  let connectionId: string;
  let productsTemplateId: string;
  let plainTemplateId: string;
  let n = 0;
  let calls: Array<{ orgId: string; message: { products?: { title: string; retailerIds: string[] } } }> = [];

  const product = async (extra: { name?: string; sku?: string; orgId?: string; archivedAt?: Date } = {}) => {
    const slug = `${stamp}-p${++n}`;
    return (
      await prisma.product.create({
        data: { name: extra.name ?? slug, slug, sku: extra.sku, archivedAt: extra.archivedAt, description: "d", price: 49_900, weight: 1, thumbnail: "https://cdn.example.invalid/x.jpg", categoryId: fixtures.categoryId, orgId: extra.orgId ?? shop },
        select: { id: true },
      })
    ).id;
  };
  const item = (productId: string, state: string, extra: { retailerId?: string; op?: string; lastSentAt?: Date } = {}) =>
    prisma.catalogueItem.upsert({
      where: { connectionId_productId: { connectionId, productId } },
      create: { connectionId, productId, retailerId: extra.retailerId ?? productId, state, op: extra.op ?? null, lastSentAt: extra.lastSentAt ?? null },
      update: { state, op: extra.op ?? null, lastSentAt: extra.lastSentAt ?? null },
    });

  const contact = async () => {
    const { id } = await prisma.contact.create({
      data: { orgId: shop, name: `Buyer ${++n}`, phoneE164: `+9195${String(Date.now()).slice(-6)}${String(n).padStart(2, "0")}`, source: "ORDER" },
      select: { id: true },
    });
    await audience.recordOptIn({ sender: shop, contactId: id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `${stamp}-${++n}` } });
    return id;
  };

  const draft = async (templateId: string, productIds: string[]) => {
    const ids = [await contact()];
    const { id: listId } = await lists.createPicked(shop, `List ${++n}`, { contactIds: ids });
    return campaigns.create(shop, fixtures.userId, { name: "New in", templateId, values: {}, productIds, listId, scheduledAt: null });
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    ({ contactListService: lists } = await import("@server/audience/contact-list.service"));
    ({ campaignService: campaigns } = await import("@server/campaigns/campaign.service"));
    ({ campaignRunService: runner } = await import("@server/campaigns/campaign-run.service"));
    ({ whatsAppSendService: sender } = await import("@server/campaigns/whatsapp-send.service"));
    ({ whatsAppDelivery: delivery } = await import("@server/campaigns/whatsapp-delivery.service"));
    channelsPort = await import("@server/channels/whatsapp-port.service");
    const settings = (await import("@server/campaigns/messaging-settings.service")).messagingSettingsService;
    fixtures = await ensureFixtures();
    shop = (await prisma.org.create({ data: { code: stamp.toUpperCase(), handle: stamp, name: "Products Shop", email: `${stamp}@example.invalid` }, select: { id: true } })).id;
    connectionId = (
      await prisma.channelConnection.create({
        data: { orgId: shop, channel: "whatsapp", state: "CONNECTED", externalAccountId: `wa-${stamp}`, externalPhoneId: `${stamp}-phone`, accessToken: "sealed-test" },
        select: { id: true },
      })
    ).id;
    await prisma.whatsAppCatalogue.create({ data: { connectionId, catalogueId: `${stamp}-cat`, phoneId: `${stamp}-phone`, state: "LIVE" } });
    await approveTemplate(prisma, shop, PRODUCTS_TEMPLATE, "EN", "MARKETING", { header: "New in for you", body: "Hi {{CUSTOMER_NAME}}!", footer: null, buttons: [{ kind: "PRODUCTS", text: "View items" }] });
    await approveTemplate(prisma, shop, PLAIN_TEMPLATE);
    const idOf = async (name: string) => (await prisma.whatsAppTemplate.findFirstOrThrow({ where: { orgId: shop, name }, select: { id: true } })).id;
    productsTemplateId = await idOf(PRODUCTS_TEMPLATE);
    plainTemplateId = await idOf(PLAIN_TEMPLATE);
    await settings.setLimit(shop, fixtures.userId, null);
    channelsPort.whatsAppPort.use({
      sendTemplate: async (orgId, message) => {
        calls.push({ orgId, message: message as never });
        return { outcome: "sent", platformMessageId: `wamid.${stamp}.${++n}` };
      },
    });
  });

  beforeEach(() => {
    calls = [];
  });

  afterAll(async () => {
    channelsPort?.whatsAppPort.use(null);
    const ids = (await prisma.campaign.findMany({ where: { orgId: shop }, select: { id: true } })).map((c) => c.id);
    const sendIds = (await prisma.whatsAppSend.findMany({ where: { orgId: shop }, select: { id: true } })).map((s) => s.id);
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'campaignId' = ANY($1) OR data->'payload'->>'sendId' = ANY($2)`, ids, sendIds);
    await prisma.connectionLane.deleteMany({ where: { connectionId } });
    await prisma.channelConnection.deleteMany({ where: { orgId: shop } });
    await prisma.product.deleteMany({ where: { orgId: shop } });
    await prisma.adminLog.deleteMany({ where: { resourceId: shop } });
    await prisma.org.delete({ where: { id: shop } });
  });

  it("sends a campaign's products as one section of retailer ids, leaving out one gone since review (Q23, Q32)", async () => {
    const [own, plain] = [await product(), await product()];
    await item(own, "SENT", { retailerId: `shop-own-${stamp}` });
    await item(plain, "SENT");
    const c = await draft(productsTemplateId, [own, plain]);
    const confirmed = await campaigns.confirm(shop, c.id, fixtures.userId, { version: 1, count: 1, at: "now" });
    expect(await runner.run({ orgId: shop, campaignId: c.id, version: confirmed.version })).toBe("done");

    const [send] = await prisma.whatsAppSend.findMany({ where: { orgId: shop, sourceRef: `campaign:${c.id}` }, select: { id: true, state: true, productIds: true } });
    expect(send).toMatchObject({ state: "QUEUED", productIds: [own, plain] });

    await item(plain, "LEFT_OUT");
    await delivery.run(shop, send.id);
    expect(calls).toHaveLength(1);
    expect(calls[0].message.products).toEqual({ title: "Picked for you", retailerIds: [`shop-own-${stamp}`] });
  });

  it("counts an update on its way to an item Meta took as there, and a first send still pending as not (Q32)", async () => {
    const [updating, fresh] = [await product(), await product()];
    await item(updating, "PENDING", { op: "UPSERT", lastSentAt: new Date() });
    await item(fresh, "PENDING", { op: "UPSERT" });
    expect(await channelsPort.whatsAppPort.onWhatsApp(shop, [fresh, updating])).toEqual([{ productId: updating, retailerId: updating }]);
  });

  it("refuses at review a product not in the catalogue, products without a products button, and a products message with none (Q23)", async () => {
    const [there, refused] = [await product(), await product()];
    await item(there, "SENT");
    await item(refused, "REFUSED");
    await expect(campaigns.review(shop, (await draft(productsTemplateId, [there, refused])).id)).rejects.toThrow(/aren't in your WhatsApp catalogue/);
    await expect(campaigns.review(shop, (await draft(plainTemplateId, [there])).id)).rejects.toThrow(/can't show products/);
    await expect(campaigns.review(shop, (await draft(productsTemplateId, [])).id)).rejects.toThrow(/at least one product/);
    await expect(campaigns.review(shop, (await draft(productsTemplateId, [there])).id)).resolves.toMatchObject({ willGet: 1 });
  });

  it("skips a send whose products are all gone, reserving nothing (Q32)", async () => {
    const gone = await product();
    await item(gone, "LEFT_OUT");
    const before = await sender.spendThisMonth(shop);
    const answer = await sender.deliverByWhatsApp({
      orgId: shop,
      contactId: await contact(),
      template: { name: PRODUCTS_TEMPLATE, language: "EN" },
      values: {},
      purpose: "MARKETING",
      sourceRef: `test:${stamp}`,
      idempotencyKey: `${stamp}-${++n}`,
      productIds: [gone],
    });
    expect(answer).toMatchObject({ outcome: "SKIPPED", reason: "NO_PRODUCTS" });
    expect((await sender.spendThisMonth(shop)).reservedPaise).toBe(before.reservedPaise);
  });

  it("never calls Meta when every product left between queueing and sending, and charges nothing (Q32)", async () => {
    const p = await product();
    await item(p, "SENT");
    const answer = await sender.deliverByWhatsApp({
      orgId: shop,
      contactId: await contact(),
      template: { name: PRODUCTS_TEMPLATE, language: "EN" },
      values: {},
      purpose: "MARKETING",
      sourceRef: `test:${stamp}`,
      idempotencyKey: `${stamp}-${++n}`,
      productIds: [p],
    });
    expect(answer.outcome).toBe("SENT_QUEUED");
    await item(p, "LEFT_OUT");
    await delivery.run(shop, answer.sendId);
    expect(calls).toHaveLength(0);
    expect(await prisma.whatsAppSend.findUniqueOrThrow({ where: { id: answer.sendId }, select: { state: true, failReason: true, actualPaise: true } })).toEqual({ state: "FAILED", failReason: "NO_PRODUCTS", actualPaise: 0 });
  });

  it("offers only the shop's products in its live catalogue, and none while the catalogue settles (Q23)", async () => {
    const [on, off] = [await product(), await product()];
    await item(on, "SENT");
    await item(off, "REFUSED");
    const offered = (await campaigns.productChoices(shop)).map((p) => p.id);
    expect(offered).toContain(on);
    expect(offered).not.toContain(off);
    const gone = await product();
    await item(gone, "LEFT_OUT");
    expect((await campaigns.productChoices(shop, [gone])).find((p) => p.id === gone)).toMatchObject({ onWhatsApp: false });
    expect((await campaigns.productChoices(shop, [on])).find((p) => p.id === on)).toMatchObject({ onWhatsApp: true });
    await prisma.whatsAppCatalogue.update({ where: { connectionId }, data: { state: "SETTLING" } });
    try {
      expect(await campaigns.productChoices(shop)).toEqual([]);
    } finally {
      await prisma.whatsAppCatalogue.update({ where: { connectionId }, data: { state: "LIVE" } });
    }
  });

  it("searches the live catalogue by name or SKU, a page at a time, never another shop's or one left out (Q24)", async () => {
    const word = `kurta${stamp}`;
    const byName = await product({ name: `Blue ${word.toUpperCase()} cotton` });
    const bySku = await product({ name: `${stamp} plain`, sku: `SKU-${word}-1` });
    const refused = await product({ name: `Red ${word}` });
    const archived = await product({ name: `Old ${word}`, archivedAt: new Date() });
    const other = (await prisma.org.create({ data: { code: `${stamp}X`.toUpperCase(), handle: `${stamp}x`, name: "Other", email: `${stamp}x@example.invalid` }, select: { id: true } })).id;
    const theirs = await product({ name: `Their ${word}`, orgId: other });
    try {
      await Promise.all([item(byName, "SENT"), item(bySku, "SENT"), item(refused, "REFUSED"), item(archived, "SENT"), item(theirs, "SENT")]);
      const found = await campaigns.searchProducts(shop, word, 1);
      expect(found.products.map((p) => p.id).sort()).toEqual([byName, bySku].sort());
      expect(found).toMatchObject({ total: 2, nextPage: null });
      expect(found.products.every((p) => p.onWhatsApp)).toBe(true);

      const many = [];
      for (let i = 0; i < CAMPAIGN_PRODUCT_PAGE; i++) many.push(await product({ name: `Many ${word} ${String(i).padStart(2, "0")}` }));
      await Promise.all(many.map((id) => item(id, "SENT")));
      const first = await campaigns.searchProducts(shop, `many ${word}`, 1);
      expect(first).toMatchObject({ total: CAMPAIGN_PRODUCT_PAGE, nextPage: null });
      const pageOne = await campaigns.searchProducts(shop, word, 1);
      expect(pageOne.products).toHaveLength(CAMPAIGN_PRODUCT_PAGE);
      expect(pageOne).toMatchObject({ total: CAMPAIGN_PRODUCT_PAGE + 2, nextPage: 2 });
      const pageTwo = await campaigns.searchProducts(shop, word, 2);
      expect(pageTwo).toMatchObject({ nextPage: null });
      expect(new Set([...pageOne.products, ...pageTwo.products].map((p) => p.id)).size).toBe(CAMPAIGN_PRODUCT_PAGE + 2);

      await prisma.whatsAppCatalogue.update({ where: { connectionId }, data: { state: "SETTLING" } });
      try {
        expect(await campaigns.searchProducts(shop, word, 1)).toEqual({ products: [], total: 0, nextPage: null });
      } finally {
        await prisma.whatsAppCatalogue.update({ where: { connectionId }, data: { state: "LIVE" } });
      }
    } finally {
      await prisma.product.deleteMany({ where: { orgId: other } });
      await prisma.org.delete({ where: { id: other } });
    }
  });

  it("never offers a products template in a chat, which cannot name products (Q32)", async () => {
    const { whatsAppTemplateService } = await import("@server/campaigns/whatsapp-template.service");
    const names = (await whatsAppTemplateService.forChat(shop, { customerName: "Asha", shopName: "Products Shop" })).map((t) => t.name);
    expect(names).toContain(PLAIN_TEMPLATE);
    expect(names).not.toContain(PRODUCTS_TEMPLATE);
  });
});
