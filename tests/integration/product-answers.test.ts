/**
 * Product answers against a real database (social-selling/product-answers unit 1): the reference a message carries,
 * remembered on the chat, and the card read live — offer, sizes in stock, an auction's hold, a Buy link.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb, type Fixtures } from "../helpers/test-db";
import type { ConversationSource, OutgoingMessage } from "@server/channels/conversation-source.types";
import type { FactOf } from "@server/shared/social-events/facts";

const RUN = Date.now();
const PREFIX = `PA-${RUN}`;
const SHOP_PHONE_ID = `PA-PHONE-${RUN}`;

describe.skipIf(!isDisposableDb)("product answers (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let replies: typeof import("@server/automations/auto-reply.service").autoReplyService;
  let intake: typeof import("@server/inbox/inbox-intake.service").inboxIntake;
  let send: typeof import("@server/inbox/inbox-send.service").inboxSendService;
  let appUrl: () => string;
  let fx: Fixtures;
  let wa = "";

  const sends: OutgoingMessage[] = [];
  const fake: ConversationSource = {
    platform: "whatsapp",
    window: () => ({ state: "open", closesAt: null }),
    async send(message) {
      sends.push(message);
      return { platformMessageId: `wamid-out-${randomUUID()}` };
    },
    markRead: async () => undefined,
    typing: async () => undefined,
    fetchMedia: async () => ({ bytes: Buffer.alloc(0), mimeType: null }),
    actions: () => [],
  };

  beforeAll(async () => {
    fx = await ensureFixtures();
    ({ prisma } = await import("@server/shared/prisma"));
    ({ autoReplyService: replies } = await import("@server/automations/auto-reply.service"));
    ({ inboxIntake: intake } = await import("@server/inbox/inbox-intake.service"));
    ({ inboxSendService: send } = await import("@server/inbox/inbox-send.service"));
    ({ appUrl } = await import("@server/shared/app-url"));
    const { registerConversationSource, resetConversationSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerConversationSource(fake);
    wa = (
      await prisma.channelConnection.create({
        data: { orgId: fx.orgId, channel: "whatsapp", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `PA-WABA-${RUN}`, externalPhoneId: SHOP_PHONE_ID },
        select: { id: true },
      })
    ).id;
    const existing = await prisma.autoReplySettings.findUnique({ where: { orgId: fx.orgId }, select: { version: true } });
    await replies.save(fx.orgId, fx.userId, { version: existing?.version ?? 0, enabled: true });
  });

  beforeEach(() => {
    sends.length = 0;
  });

  afterAll(async () => {
    const { registerBuiltSources, resetConversationSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerBuiltSources();
    const products = (await prisma.product.findMany({ where: { name: { startsWith: PREFIX } }, select: { id: true } })).map((p) => p.id);
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = $1`, fx.orgId);
    await prisma.autoReplyPending.deleteMany({ where: { orgId: fx.orgId } });
    await prisma.autoReplySettings.deleteMany({ where: { orgId: fx.orgId } });
    await prisma.adminLog.deleteMany({ where: { resourceId: fx.orgId, action: "AUTO_REPLIES_SAVED" } });
    await prisma.conversation.deleteMany({ where: { connectionId: wa } });
    await prisma.channelConnection.deleteMany({ where: { id: wa } });
    await prisma.checkoutLink.deleteMany({ where: { orgId: fx.orgId, source: "AUTOMATIC", sourceRef: { contains: ":product" } } });
    await prisma.biddingEvent.deleteMany({ where: { productId: { in: products } } });
    await prisma.promotion.deleteMany({ where: { label: { startsWith: PREFIX } } });
    await prisma.postDestination.deleteMany({ where: { platformId: { startsWith: PREFIX } } });
    await prisma.post.deleteMany({ where: { orgId: fx.orgId, productIds: { hasSome: products } } });
    await prisma.product.deleteMany({ where: { id: { in: products } } });
    await prisma.productFamily.deleteMany({ where: { name: { startsWith: PREFIX } } });
  });

  async function product(name: string, price: number, stock: number, familyId?: string) {
    const unique = `${PREFIX}-${name}-${randomUUID().slice(0, 6)}`.toLowerCase();
    return prisma.product.create({
      data: {
        name: `${PREFIX} ${name}`, slug: unique, description: "fixture", price, thumbnail: "https://example.invalid/x.webp",
        weight: 0.5, categoryId: fx.categoryId, orgId: fx.orgId, familyId,
        stockLocations: { create: { orgAddressId: fx.orgAddressId, quantity: stock } },
      },
      select: { id: true, slug: true, name: true },
    });
  }

  function message(personKey: string, text: string | null, over: Partial<FactOf<"inbound-message">> = {}): FactOf<"inbound-message"> {
    return {
      kind: "inbound-message", key: `ev-${randomUUID()}`, connectionId: wa, platform: "whatsapp", occurredAt: new Date(),
      personKey, personScopedId: null, personName: "Ayesha", personHandle: null, personPhone: null,
      messageId: `wamid-${randomUUID()}`, messageKind: "text", text, attachments: [], replyTo: null, buttonPayload: null,
      storyRef: null, productRetailerId: null, referral: null, unsupportedLabel: null, coordinates: null, ...over,
    };
  }

  /** The inbox stores it, automations decide and queue, the queued replies go to the fake source; their texts. */
  async function sink(fact: FactOf<"inbound-message">): Promise<string[]> {
    await intake.messages([fact], true);
    await replies.messages([fact]);
    const rows = await prisma.message.findMany({ where: { orgId: fx.orgId, author: "AUTOMATIC", state: "QUEUED" }, select: { id: true } });
    for (const row of rows) await send.deliver(fx.orgId, row.id);
    return sends.map((s) => s.text ?? "");
  }

  async function chatOf(fact: FactOf<"inbound-message">) {
    const row = await prisma.message.findFirst({ where: { orgId: fx.orgId, platformMessageId: fact.messageId }, select: { conversation: { select: { id: true, productContext: true, needsYou: true } } } });
    return row!.conversation;
  }

  it("a reply to the shop's story about a kurta gets its offer price, sizes in stock and a Buy link that picks the size (spec A1, A3)", async () => {
    const family = await prisma.productFamily.create({ data: { orgId: fx.orgId, name: `${PREFIX} kurta` } });
    const small = await product("Kurta a S", 119_900, 0, family.id);
    const medium = await product("Kurta b M", 119_900, 4, family.id);
    const large = await product("Kurta c L", 119_900, 2, family.id);
    await prisma.promotion.create({
      data: {
        label: `${PREFIX} 25% off`, scope: "ORG", orgId: fx.orgId, trigger: "AUTOMATIC", valueType: "PERCENT", percentBps: 2500,
        startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 3_600_000), targets: { create: [{ productId: medium.id }] },
      },
    });
    const post = await prisma.post.create({ data: { orgId: fx.orgId, createdById: fx.userId, productIds: [medium.id] }, select: { id: true } });
    await prisma.postDestination.create({ data: { postId: post.id, kind: "IG_STORY", state: "PUBLISHED", platformId: `${PREFIX}-story` } });

    const fact = message(`pa-a1-${RUN}`, "price?", { messageKind: "story-reply", storyRef: `${PREFIX}-story` });
    const [text] = await sink(fact);
    expect(text).toContain(`${medium.name} · ₹899.25 (was ₹1,199) · In stock: ${medium.name}, ${large.name}`);
    expect(text).not.toContain(small.name);
    const buy = /Buy now: (\S+)/.exec(text)?.[1];
    expect(buy).toBeTruthy();
    expect(text).toContain(`See details: ${appUrl()}/product/${medium.slug}`);
    const link = await prisma.checkoutLink.findFirstOrThrow({ where: { token: buy!.split("/").at(-1)! } });
    expect(link).toMatchObject({ source: "AUTOMATIC", items: [{ productId: medium.id, quantity: 1, pickSize: true }] });
    expect((await chatOf(fact)).productContext).toMatchObject({ productIds: [medium.id], source: "story_reply" });
  });

  it("a product held by an auction says it is not for sale, with no Buy link (spec A3, ADR-0023)", async () => {
    const piece = await product("Antique tray", 500_000, 1);
    const slug = `${PREFIX}-bid-${randomUUID().slice(0, 6)}`.toLowerCase();
    await prisma.biddingEvent.create({
      data: {
        slug, productId: piece.id, orgId: fx.orgId, createdById: fx.userId, startAt: new Date(Date.now() - 60_000), endAt: new Date(Date.now() + 3_600_000),
        startingBidPaise: 200_000, maxIncreasePaise: 100_000, quickBidsPaise: [5_000], referencePricePaise: 200_000, status: "OPEN",
      },
    });
    const texts = await sink(message(`pa-auction-${RUN}`, "rate?", { productRetailerId: piece.id }));
    expect(texts).toEqual([`This piece is in an auction right now and not for sale.\nSee auction: ${appUrl()}/bid/${slug}`]);
  });

  it("the chat remembers its product: a later question with no reference is answered, a link replaces it (D1)", async () => {
    const person = `pa-ctx-${RUN}`;
    const dupatta = await product("Dupatta", 49_900, 3);
    const abaya = await product("Abaya", 249_900, 0);
    await sink(message(person, "hi", { productRetailerId: dupatta.id }));
    sends.length = 0;
    const [again] = await sink(message(person, "kitna hai?"));
    expect(again).toContain(`${dupatta.name} · ₹499 · In stock`);

    sends.length = 0;
    const linked = message(person, `price? ${appUrl()}/product/${abaya.slug}`);
    const [out] = await sink(linked);
    expect(out).toBe(`${abaya.name} · ₹2,499 · Out of stock right now\nSee details: ${appUrl()}/product/${abaya.slug}`);
    expect((await chatOf(linked)).productContext).toMatchObject({ productIds: [abaya.id], source: "product_link" });
  });

  it("a shared post's archived products are not in view, so the one still sold is answered (D1, R8)", async () => {
    const kept = await product("Kept", 30_000, 2);
    const archived = await product("Archived", 30_000, 2);
    await prisma.product.update({ where: { id: archived.id }, data: { archivedAt: new Date() } });
    const post = await prisma.post.create({ data: { orgId: fx.orgId, createdById: fx.userId, productIds: [archived.id, kept.id] }, select: { id: true } });
    await prisma.postDestination.create({ data: { postId: post.id, kind: "IG_FEED", state: "PUBLISHED", platformId: `${PREFIX}-post` } });
    const [text] = await sink(message(`pa-share-${RUN}`, "price", { messageKind: "share", storyRef: `${PREFIX}-post` }));
    expect(text).toContain(`${kept.name} · ₹300 · In stock`);
  });

  it("no product in view is never guessed, and one no longer sold goes to a person (Q1, R6)", async () => {
    const person = `pa-none-${RUN}`;
    await sink(message(person, "hello"));
    sends.length = 0;
    const plain = message(person, "price?");
    expect((await sink(plain)).join()).not.toContain("₹");
    expect((await chatOf(plain)).productContext).toBeNull();

    const gone = await product("Gone", 10_000, 5);
    const asked = message(`pa-gone-${RUN}`, "hi", { productRetailerId: gone.id });
    await sink(asked);
    await prisma.product.update({ where: { id: gone.id }, data: { archivedAt: new Date() } });
    sends.length = 0;
    const late = message(`pa-gone-${RUN}`, "price?");
    const texts = await sink(late);
    expect(texts.join()).not.toContain("₹");
    expect((await chatOf(late)).needsYou).toBe(true);
  });
});
