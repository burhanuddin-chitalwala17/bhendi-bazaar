/**
 * Product answers against a real database (social-selling/product-answers unit 1): the reference a message carries,
 * remembered on the chat, and the card read live — offer, sizes in stock, an auction's hold, a Buy link; unit 2: which-one,
 * the back-in-stock request and the day's counts.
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
    await prisma.autoAnswer.deleteMany({ where: { orgId: fx.orgId } });
    await prisma.backInStockRequest.deleteMany({ where: { orgId: fx.orgId } });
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

  async function posted(name: string, ...products: string[]) {
    const post = await prisma.post.create({ data: { orgId: fx.orgId, createdById: fx.userId, productIds: products }, select: { id: true } });
    await prisma.postDestination.create({ data: { postId: post.id, kind: "IG_FEED", state: "PUBLISHED", platformId: `${PREFIX}-${name}`, publishedAt: new Date() } });
  }

  it("price? with nothing in view offers the recently posted products that match its words, as buttons; a tap answers (spec A4, D4)", async () => {
    const word = `zari${RUN}`;
    const lehenga = await product(`${word} lehenga`, 499_900, 2);
    const choli = await product(`${word} choli`, 199_900, 1);
    const other = await product("Plain stole", 29_900, 5);
    await posted("which-a", lehenga.id, other.id);
    await posted("which-b", choli.id);
    const person = `pa-which-${RUN}`;
    await sink(message(person, "hello"));
    sends.length = 0;

    const asked = message(person, `${word} price?`);
    await sink(asked);
    const which = sends.at(-1)!;
    expect(which.text).toBe("Which one do you mean?");
    const payloads = which.buttons!.map((b) => b.payload);
    expect(payloads.slice(0, 2).sort()).toEqual([`AR:P:${lehenga.id}`, `AR:P:${choli.id}`].sort());
    expect(payloads.length).toBeLessThanOrEqual(3);
    expect(which.buttons!.every((b) => [...b.title].length <= 20)).toBe(true);
    expect((await chatOf(asked)).productContext).toBeNull();

    sends.length = 0;
    const tap = message(person, "lehenga", { messageKind: "button", buttonPayload: `AR:P:${lehenga.id}` });
    const [card] = await sink(tap);
    expect(card).toContain(`${lehenga.name} · ₹4,999 · In stock`);
    expect((await chatOf(tap)).productContext).toMatchObject({ productIds: [lehenga.id], source: "picked" });
  });

  it("several products in view are offered, never guessed (Q5)", async () => {
    const a = await product("Pair a", 10_000, 1);
    const b = await product("Pair b", 20_000, 1);
    await posted("pair", a.id, b.id);
    const texts = await sink(message(`pa-pair-${RUN}`, "price?", { messageKind: "share", storyRef: `${PREFIX}-pair` }));
    expect(texts).toEqual(["Which one do you mean?"]);
    expect(sends[0].buttons!.map((x) => x.payload)).toEqual([`AR:P:${a.id}`, `AR:P:${b.id}`]);
  });

  it("an out-of-stock card offers back-in-stock; the tap is kept once and confirmed (D5, Q3)", async () => {
    const person = `pa-back-${RUN}`;
    const abaya = await product("Back abaya", 249_900, 0);
    await sink(message(person, "price?", { productRetailerId: abaya.id }));
    expect(sends[0].buttons).toEqual([{ payload: `AR:B:${abaya.id}`, title: "Notify me when back" }]);

    sends.length = 0;
    const tap = message(person, "Notify me when back", { messageKind: "button", buttonPayload: `AR:B:${abaya.id}` });
    expect(await sink(tap)).toEqual(["We'll message you when it's back."]);
    await replies.messages([tap]);
    const kept = await prisma.backInStockRequest.findMany({ where: { orgId: fx.orgId, productId: abaya.id } });
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ platform: "whatsapp", personKey: person, consentEvidence: { messageId: tap.messageId } });
  });

  it("a back-in-stock tap naming a product that is not the shop's keeps nothing and goes to a person (D5)", async () => {
    const person = `pa-forged-${RUN}`;
    await sink(message(person, "hello"));
    sends.length = 0;
    const tap = message(person, "x", { messageKind: "button", buttonPayload: "AR:B:not-a-product" });
    await sink(tap);
    expect(await prisma.backInStockRequest.count({ where: { personKey: person } })).toBe(0);
    expect((await chatOf(tap)).needsYou).toBe(true);
  });

  it("the day's counts: questions, answered automatically, and the rest; which-one taps answer their question once (spec A5, D6, Q8)", async () => {
    const { productAnswers } = await import("@server/automations/product-answer.service");
    const { indiaToday } = await import("@server/shared/india-time");
    const before = await productAnswers.counts(fx.orgId, indiaToday());
    const word = `bandhani${RUN}`;
    const saree = await product(`${word} saree`, 99_900, 3);
    await posted("count", saree.id);
    const person = `pa-count-${RUN}`;
    const answered = message(`pa-count-a-${RUN}`, "price?", { productRetailerId: saree.id });
    await sink(answered);
    await replies.messages([answered]);
    await sink(message(person, "hello"));
    await sink(message(person, `${word} price?`));
    const tap = message(person, "s", { messageKind: "button", buttonPayload: `AR:P:${saree.id}` });
    await sink(tap);
    await replies.messages([tap]);
    // A second tap on the same which-one is the same question.
    await sink(message(person, "again", { messageKind: "button", buttonPayload: `AR:P:${saree.id}` }));
    const gone = await product("Count gone", 10_000, 1);
    const later = message(`pa-count-g-${RUN}`, "hi", { productRetailerId: gone.id });
    await sink(later);
    await prisma.product.update({ where: { id: gone.id }, data: { archivedAt: new Date() } });
    await sink(message(`pa-count-g-${RUN}`, "price?"));

    const after = await productAnswers.counts(fx.orgId, indiaToday());
    expect({ questions: after.questions - before.questions, answered: after.answered - before.answered, needYou: after.needYou - before.needYou }).toEqual({ questions: 3, answered: 2, needYou: 1 });
  });
  it("the Inbox strip shows yesterday's figures and opens the chats still needing the shop (spec A5, D6)", async () => {
    const { autoAnswerRepository } = await import("@server/automations/auto-answer.repository");
    const { productAnswers } = await import("@server/automations/product-answer.service");
    const day = "2020-01-02";
    const now = new Date("2020-01-03T06:00:00Z");
    expect(await replies.productStrip(fx.orgId, now)).toBeNull();
    const a = message(`pa-strip-a-${RUN}`, "hello");
    const b = message(`pa-strip-b-${RUN}`, "hello");
    const c = message(`pa-strip-c-${RUN}`, "hello");
    await sink(a);
    await sink(b);
    await sink(c);
    const [chatA, chatB, chatC] = [(await chatOf(a)).id, (await chatOf(b)).id, (await chatOf(c)).id];
    const row = (conversationId: string, outcome: "ANSWERED" | "ASKED_WHICH" | "NOT_ANSWERED") =>
      autoAnswerRepository.record({ orgId: fx.orgId, day, kind: "PRODUCT", conversationId, messageId: `strip-${randomUUID()}`, outcome });
    await row(chatA, "ANSWERED");
    await row(chatA, "NOT_ANSWERED");
    await row(chatB, "ASKED_WHICH");
    await row(chatB, "NOT_ANSWERED");
    await row(chatC, "ANSWERED");

    expect(await replies.productStrip(fx.orgId, now)).toEqual({ day, questions: 5, answered: 2, needYou: 3 });
    expect((await productAnswers.needingYou(fx.orgId, day)).sort()).toEqual([chatA, chatB].sort());
    // Only this shop's chats come back as rows.
    const { inboxRead } = await import("@server/inbox/inbox-read.service");
    expect((await inboxRead.rows(fx.orgId, [chatA, "not-a-chat"])).map((r) => r.id)).toEqual([chatA]);
    expect(await inboxRead.rows(`another-shop-${RUN}`, [chatA])).toEqual([]);
    // A day with nothing to show is hidden, not zero (ux.md "First use").
    expect(await replies.productStrip(fx.orgId, new Date("2020-01-05T06:00:00Z"))).toBeNull();
  });

  it("switched off, a product question gets no card and no count, and the strip is hidden (ux.md Switch, Off)", async () => {
    const { productAnswers } = await import("@server/automations/product-answer.service");
    const { indiaToday } = await import("@server/shared/india-time");
    const kurta = await product("Switch kurta", 89_900, 2);
    const version = (await replies.settings(fx.orgId)).version;
    const off = await replies.save(fx.orgId, fx.userId, { version, parts: { products: { enabled: false } } });
    expect(off.productsOn).toBe(false);
    try {
      const before = await productAnswers.counts(fx.orgId, indiaToday());
      const texts = await sink(message(`pa-switch-${RUN}`, "price?", { productRetailerId: kurta.id }));
      expect(texts.join("\n")).not.toContain("Buy now");
      // A which-one button tapped while off is not answered with a card either.
      sends.length = 0;
      const tapped = await sink(message(`pa-switch-${RUN}`, "s", { messageKind: "button", buttonPayload: `AR:P:${kurta.id}` }));
      expect(tapped.join("\n")).not.toContain("Buy now");
      expect(await productAnswers.counts(fx.orgId, indiaToday())).toEqual(before);
      expect(await replies.productStrip(fx.orgId, new Date("2020-01-03T06:00:00Z"))).toBeNull();
    } finally {
      const on = await replies.save(fx.orgId, fx.userId, { version: off.version, parts: { products: { enabled: true } } });
      expect(on.productsOn).toBe(true);
    }
  });
});
