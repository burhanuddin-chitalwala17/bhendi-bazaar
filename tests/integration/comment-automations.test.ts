/**
 * Comment-to-DM against a real database (social-selling/comment-automations unit 1): a keyword comment is
 * claimed once and answered by one automatic private reply through the inbox; a repeat, a paused rule, a
 * comment over 7 days, the shop's own comments and archived products send nothing. The platform is a fake
 * Instagram source; nothing leaves.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ensureFixtures, isDisposableDb, type Fixtures } from "../helpers/test-db";
import type { ConversationSource, OutgoingMessage } from "@server/channels/conversation-source.types";
import type { FactOf } from "@server/shared/social-events/facts";

const RUN = Date.now();
const DAY = 86_400_000;
const SHOP_ACCOUNT = `CA-SHOP-${RUN}`;

describe.skipIf(!isDisposableDb)("comment-to-DM (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let automation: typeof import("@server/automations/comment-automation.service").commentAutomation;
  let intake: typeof import("@server/inbox/inbox-intake.service").inboxIntake;
  let send: typeof import("@server/inbox/inbox-send.service").inboxSendService;
  let fx: Fixtures;
  let orgId = "";
  let ig = "";
  let userId = "";

  const sends: OutgoingMessage[] = [];
  let rateLimited = false;
  const fake: ConversationSource = {
    platform: "instagram",
    window: ({ kind }) => ({ state: kind === "COMMENT" ? "open" : "shut", closesAt: null }),
    async send(message) {
      if (rateLimited) {
        const { MetaError } = await import("@server/channels/providers/meta/errors");
        throw new MetaError("rate_limited", "test.send");
      }
      sends.push(message);
      return { platformMessageId: `mid.out-${randomUUID()}` };
    },
    markRead: async () => undefined,
    typing: async () => undefined,
    fetchMedia: async () => ({ bytes: Buffer.alloc(0), mimeType: null }),
    actions: (kind) => (kind === "COMMENT" ? ["hide_comment", "unhide_comment", "private_reply"] : []),
    privateReplyClosesAt: (at) => new Date(at.getTime() + 7 * DAY),
  };

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_APP_URL ??= "http://localhost:3000";
    ({ prisma } = await import("@server/shared/prisma"));
    ({ commentAutomation: automation } = await import("@server/automations/comment-automation.service"));
    ({ inboxIntake: intake } = await import("@server/inbox/inbox-intake.service"));
    ({ inboxSendService: send } = await import("@server/inbox/inbox-send.service"));
    const { registerConversationSource, resetConversationSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerConversationSource(fake);
    fx = await ensureFixtures();
    const org = await prisma.org.create({
      data: { code: `CA-${RUN}`, handle: `ca${RUN}`, name: "Comment shop", email: `ca-${RUN}@example.invalid` },
      select: { id: true },
    });
    orgId = org.id;
    ig = (
      await prisma.channelConnection.create({
        data: { orgId, channel: "instagram", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: SHOP_ACCOUNT },
        select: { id: true },
      })
    ).id;
    userId = (await prisma.user.create({ data: { email: `ca-member-${RUN}@example.invalid`, name: "Farida" }, select: { id: true } })).id;
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = $1`, orgId);
    await prisma.commentMatch.deleteMany({ where: { orgId } });
    await prisma.commentRule.deleteMany({ where: { orgId } });
    await prisma.checkoutLink.deleteMany({ where: { orgId } });
    const posts = await prisma.post.findMany({ where: { orgId }, select: { id: true } });
    await prisma.postDestination.deleteMany({ where: { postId: { in: posts.map((p) => p.id) } } });
    await prisma.post.deleteMany({ where: { orgId } });
    await prisma.product.deleteMany({ where: { orgId } });
    await prisma.mediaAsset.deleteMany({ where: { orgId } });
    await prisma.conversation.deleteMany({ where: { orgId } });
    await prisma.channelConnection.deleteMany({ where: { orgId } });
    await prisma.orgDataKey.deleteMany({ where: { orgId } });
    await prisma.org.deleteMany({ where: { id: orgId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    const { resetConversationSources, registerBuiltSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerBuiltSources();
  });

  beforeEach(() => {
    sends.length = 0;
    rateLimited = false;
  });

  async function product(name = `Abaya ${randomUUID().slice(0, 6)}`) {
    const slug = `ca-${randomUUID()}`;
    return prisma.product.create({
      data: { name, slug, description: "fixture", price: 129_900, thumbnail: "https://example.invalid/x.webp", weight: 0.5, categoryId: fx.categoryId, orgId },
      select: { id: true, slug: true, name: true },
    });
  }

  /** A post the shop scheduled from here and Instagram published, with its rule. */
  async function publishedPost(productIds: string[], rule: Partial<{ keyword: string; paused: boolean; publicReply: boolean; messageTemplate: string }> = {}) {
    const mediaId = `media-${randomUUID()}`;
    const post = await prisma.post.create({
      data: { orgId, createdById: userId, state: "DONE", productIds, destinations: { create: { kind: "IG_FEED", state: "PUBLISHED", platformId: mediaId } } },
      select: { id: true },
    });
    const created = await prisma.commentRule.create({
      data: { orgId, postId: post.id, keyword: rule.keyword ?? "SHOP", messageTemplate: rule.messageTemplate ?? "Here's what you asked about 👇", productIds, paused: rule.paused ?? false, publicReply: rule.publicReply ?? false },
      select: { id: true },
    });
    return { postId: post.id, mediaId, ruleId: created.id };
  }

  function commentFact(mediaId: string, text: string, over: Partial<FactOf<"comment">> = {}): FactOf<"comment"> {
    const personKey = over.personKey ?? `IGU-${randomUUID()}`;
    return {
      kind: "comment",
      key: `ev-${randomUUID()}`,
      connectionId: ig,
      platform: "instagram",
      occurredAt: new Date(),
      personKey,
      personScopedId: personKey,
      personName: null,
      personHandle: "ayesha",
      personPhone: null,
      commentId: `c-${randomUUID()}`,
      parentId: null,
      mediaId,
      text,
      ...over,
    };
  }

  /** What a drain does: the inbox's sink first, then this one (A-D7). */
  async function drain(facts: Array<FactOf<"comment">>) {
    await intake.comments(facts);
    await automation.comments(facts);
  }

  const dmsTo = (personKey: string) =>
    prisma.message.findMany({ where: { orgId, author: "AUTOMATIC", direction: "OUT", conversation: { kind: "DM", personKey } }, select: { id: true, refersTo: true } });
  const matchOf = (commentId: string) => prisma.commentMatch.findUnique({ where: { commentId } });

  async function dmText(messageId: string) {
    const { seal } = await import("@server/shared/seal/seal");
    const row = await prisma.message.findUniqueOrThrow({ where: { id: messageId }, select: { bodySealed: true } });
    return await seal.open({ orgId, table: "Message", rowId: messageId }, row.bodySealed!);
  }

  it("a comment 'shop 🙏' gets one DM with the product's link, in the inbox marked Automatic (spec A1)", async () => {
    const abaya = await product("Black nidha abaya");
    const post = await publishedPost([abaya.id]);
    const fact = commentFact(post.mediaId, "shop 🙏");
    await drain([fact]);

    const dms = await dmsTo(fact.personKey);
    expect(dms).toHaveLength(1);
    expect(dms[0]!.refersTo).toBe(fact.commentId);
    const text = await dmText(dms[0]!.id);
    expect(text).toContain("Black nidha abaya");
    expect(text).toMatch(new RegExp(`Buy now: http://localhost:3000/c/ca${RUN}/[A-Za-z0-9_-]{22}`));
    expect(text).toContain(`See details: http://localhost:3000/product/${abaya.slug}`);
    expect(await matchOf(fact.commentId)).toMatchObject({ outcome: "SENT", messageId: dms[0]!.id, postId: post.postId, ruleId: post.ruleId });
    const link = await prisma.checkoutLink.findFirstOrThrow({ where: { orgId, sourceRef: (await matchOf(fact.commentId))!.id } });
    expect(link.source).toBe("AUTOMATIC");

    // No public reply unless the rule asks for one (Q4: off by default).
    expect(await prisma.message.count({ where: { orgId, author: "AUTOMATIC", conversation: { kind: "COMMENT", threadKey: `comment:${fact.commentId}` } } })).toBe(0);

    // The inbox's job sends it as the comment's private reply.
    await send.deliver(orgId, dms[0]!.id);
    expect(sends).toHaveLength(1);
    expect(sends[0]).toMatchObject({ privateReplyTo: fact.commentId, conversation: { kind: "DM", personKey: fact.personKey } });
  });

  it("a redelivered comment sends nothing more (R5)", async () => {
    const post = await publishedPost([(await product()).id]);
    const fact = commentFact(post.mediaId, "SHOP");
    await drain([fact]);
    await drain([fact]);
    await automation.comments([fact]);
    expect(await dmsTo(fact.personKey)).toHaveLength(1);
  });

  it("the same person commenting SHOP again on that post gets nothing more, and it is recorded (spec A2)", async () => {
    const post = await publishedPost([(await product()).id]);
    const first = commentFact(post.mediaId, "SHOP");
    const second = commentFact(post.mediaId, "shop please!!", { personKey: first.personKey });
    await drain([first]);
    await drain([second]);
    expect(await dmsTo(first.personKey)).toHaveLength(1);
    expect((await matchOf(second.commentId))?.outcome).toBe("REPEAT");
  });

  it("the shop-wide rule answers a comment on a post made in the Instagram app (spec A3)", async () => {
    await prisma.commentRule.create({ data: { orgId, postId: null, keyword: "LINK", messageTemplate: "Our shop: see the link 👇", productIds: [] } });
    const fact = commentFact(`app-made-${randomUUID()}`, "link bhejo");
    await drain([fact]);
    const dms = await dmsTo(fact.personKey);
    expect(dms).toHaveLength(1);
    expect(await dmText(dms[0]!.id)).toBe("Our shop: see the link 👇");
    expect(await matchOf(fact.commentId)).toMatchObject({ outcome: "SENT", postId: null, mediaId: fact.mediaId });
  });

  it("a paused rule sends nothing; resumed, it answers new comments (spec A4)", async () => {
    const post = await publishedPost([(await product()).id], { paused: true });
    const whilePaused = commentFact(post.mediaId, "SHOP");
    await drain([whilePaused]);
    expect(await dmsTo(whilePaused.personKey)).toHaveLength(0);
    expect(await matchOf(whilePaused.commentId)).toBeNull();

    await prisma.commentRule.update({ where: { id: post.ruleId }, data: { paused: false } });
    const afterResume = commentFact(post.mediaId, "SHOP");
    await drain([afterResume]);
    expect(await dmsTo(afterResume.personKey)).toHaveLength(1);
  });

  it("a comment reached after 7 days gets nothing and is marked too late (spec A5)", async () => {
    const post = await publishedPost([(await product()).id]);
    const fact = commentFact(post.mediaId, "SHOP", { occurredAt: new Date(Date.now() - 8 * DAY) });
    await drain([fact]);
    expect(await dmsTo(fact.personKey)).toHaveLength(0);
    expect((await matchOf(fact.commentId))?.outcome).toBe("TOO_LATE");
    expect(await prisma.checkoutLink.count({ where: { orgId, sourceRef: (await matchOf(fact.commentId))!.id } })).toBe(0);
  });

  it("the shop's own comments, replies within a thread and other words are never answered (R3, R6)", async () => {
    const post = await publishedPost([(await product()).id]);
    const ours = commentFact(post.mediaId, "SHOP", { personKey: SHOP_ACCOUNT, personScopedId: SHOP_ACCOUNT });
    const top = commentFact(post.mediaId, "how much?");
    const reply = commentFact(post.mediaId, "SHOP", { parentId: top.commentId });
    const shopping = commentFact(post.mediaId, "shopping kab?");
    await drain([ours, top, reply, shopping]);
    for (const fact of [ours, top, reply, shopping]) {
      expect(await matchOf(fact.commentId)).toBeNull();
      expect(await dmsTo(fact.personKey)).toHaveLength(0);
    }
  });

  it("an archived product's link is never sent; with none left, nothing is sent and the activity says why (R8)", async () => {
    const kept = await product("Kept abaya");
    const gone = await product("Gone abaya");
    await prisma.product.update({ where: { id: gone.id }, data: { archivedAt: new Date() } });
    const post = await publishedPost([gone.id, kept.id]);
    const fact = commentFact(post.mediaId, "SHOP");
    await drain([fact]);
    const text = await dmText((await dmsTo(fact.personKey))[0]!.id);
    expect(text).toContain("Kept abaya");
    expect(text).not.toContain("Gone abaya");
    expect(text).not.toContain(gone.slug);

    const allGone = await publishedPost([gone.id]);
    const late = commentFact(allGone.mediaId, "SHOP");
    await drain([late]);
    expect(await dmsTo(late.personKey)).toHaveLength(0);
    expect(await matchOf(late.commentId)).toMatchObject({ outcome: "NOTHING_TO_SEND", reason: "products_gone" });
  });

  it("a comment a member already answered by DM is recorded as failed, not sent twice (R5)", async () => {
    const post = await publishedPost([(await product()).id]);
    const fact = commentFact(post.mediaId, "SHOP");
    await intake.comments([fact]);
    const thread = await prisma.conversation.findFirstOrThrow({ where: { orgId, threadKey: `comment:${fact.commentId}` }, select: { id: true } });
    await send.privateReply(orgId, userId, thread.id, { clientId: randomUUID(), text: "Here you go" });
    await automation.comments([fact]);
    expect(await dmsTo(fact.personKey)).toHaveLength(0);
    expect(await matchOf(fact.commentId)).toMatchObject({ outcome: "FAILED", reason: "already_answered" });
  });

  it("an optional public reply says a DM was sent, once (R4)", async () => {
    const post = await publishedPost([(await product()).id], { publicReply: true });
    const fact = commentFact(post.mediaId, "SHOP");
    await drain([fact]);
    await drain([fact]);
    const publicReplies = await prisma.message.findMany({
      where: { orgId, author: "AUTOMATIC", conversation: { kind: "COMMENT", threadKey: `comment:${fact.commentId}` } },
      select: { id: true },
    });
    expect(publicReplies).toHaveLength(1);
    expect(await dmText(publicReplies[0]!.id)).toBe("Sent you a DM 📩");

    // Only the private reply waits out the rate limit; the public one keeps the inbox's one retry (Q13).
    rateLimited = true;
    for (let attempt = 0; attempt < 2; attempt++) {
      await prisma.message.update({ where: { id: publicReplies[0]!.id }, data: { sendAfter: null } });
      await send.deliver(orgId, publicReplies[0]!.id);
    }
    expect((await prisma.message.findUniqueOrThrow({ where: { id: publicReplies[0]!.id } })).state).toBe("FAILED");
  });

  it("one DM per person per post whichever rule sent it: the shop-wide rule's DM counts against a post rule made later (Q6)", async () => {
    const shopWide = await prisma.commentRule.findFirst({ where: { orgId, postId: null }, select: { id: true } });
    if (shopWide) await prisma.commentRule.update({ where: { id: shopWide.id }, data: { keyword: "SHOP", messageTemplate: "Shop-wide 👇" } });
    else await prisma.commentRule.create({ data: { orgId, postId: null, keyword: "SHOP", messageTemplate: "Shop-wide 👇", productIds: [] } });
    const mediaId = `app-made-${randomUUID()}`;
    const first = commentFact(mediaId, "SHOP");
    await drain([first]);
    // The post turns out to be ours, with its own rule.
    const post = await prisma.post.create({
      data: { orgId, createdById: userId, state: "DONE", productIds: [], destinations: { create: { kind: "IG_FEED", state: "PUBLISHED", platformId: mediaId } } },
      select: { id: true },
    });
    await prisma.commentRule.create({ data: { orgId, postId: post.id, keyword: "SHOP", messageTemplate: "Post rule 👇", productIds: [] } });
    const second = commentFact(mediaId, "SHOP", { personKey: first.personKey });
    await drain([second]);
    expect(await dmsTo(first.personKey)).toHaveLength(1);
    expect((await matchOf(second.commentId))?.outcome).toBe("REPEAT");
  });

  it("a comment the inbox never stored dies as a poison fact and leaves no claim behind (D4)", async () => {
    const { PermanentFactError } = await import("@server/shared/social-events/sinks");
    const post = await publishedPost([(await product()).id]);
    const fact = commentFact(post.mediaId, "SHOP");
    await expect(automation.comments([fact])).rejects.toBeInstanceOf(PermanentFactError);
    expect(await matchOf(fact.commentId)).toBeNull();

    // Once the inbox has it, the drain's retry claims afresh and sends one DM.
    await drain([fact]);
    expect(await dmsTo(fact.personKey)).toHaveLength(1);
  });

  it("a member's private reply at the rate limit keeps its one retry; only an automatic one waits it out (inbox-core Q9, Q13)", async () => {
    const post = await publishedPost([(await product()).id]);
    const fact = commentFact(post.mediaId, "how much?");
    await intake.comments([fact]);
    const thread = await prisma.conversation.findFirstOrThrow({ where: { orgId, threadKey: `comment:${fact.commentId}` }, select: { id: true } });
    const answer = await send.privateReply(orgId, userId, thread.id, { clientId: randomUUID(), text: "₹1,299" });
    rateLimited = true;
    for (let attempt = 0; attempt < 2; attempt++) {
      await prisma.message.update({ where: { id: answer.message.id }, data: { sendAfter: null } });
      await send.deliver(orgId, answer.message.id);
    }
    expect((await prisma.message.findUniqueOrThrow({ where: { id: answer.message.id } })).state).toBe("FAILED");
  });

  it("a burst of 500 comments is all claimed and queued; at the rate limit an automatic DM waits rather than failing (R7)", async () => {
    const post = await publishedPost([(await product()).id]);
    const burst = Array.from({ length: 500 }, (_, i) => commentFact(post.mediaId, i % 2 ? "SHOP" : "Shop 🙏"));
    await drain(burst);
    const queued = await prisma.commentMatch.count({ where: { orgId, mediaId: post.mediaId, outcome: "SENT", messageId: { not: null } } });
    expect(queued).toBe(500);

    rateLimited = true;
    const [one] = await dmsTo(burst[0]!.personKey);
    for (let attempt = 0; attempt < 3; attempt++) {
      await prisma.message.update({ where: { id: one!.id }, data: { sendAfter: null } });
      await send.deliver(orgId, one!.id);
      expect((await prisma.message.findUniqueOrThrow({ where: { id: one!.id } })).state).toBe("QUEUED");
    }
    rateLimited = false;
    await prisma.message.update({ where: { id: one!.id }, data: { sendAfter: null } });
    await send.deliver(orgId, one!.id);
    expect((await prisma.message.findUniqueOrThrow({ where: { id: one!.id } })).state).toBe("SENT");
  }, 120_000);

  describe("unit 2: default-on, Pause and Resume, the post's activity", () => {
    let postService: typeof import("@server/social/post.service").postService;
    let rules: typeof import("@server/automations/comment-rule.service").commentRuleService;
    let activity: typeof import("@server/automations/comment-activity.read").commentActivityRead;
    let picture = "";

    beforeAll(async () => {
      ({ postService } = await import("@server/social/post.service"));
      ({ commentRuleService: rules } = await import("@server/automations/comment-rule.service"));
      ({ commentActivityRead: activity } = await import("@server/automations/comment-activity.read"));
      await import("@server/automations/automations.hooks");
      const { registerDestinationPlug, resetDestinationPlugs } = await import("@server/social/destinations");
      const { z } = await import("zod");
      resetDestinationPlugs();
      for (const kind of ["IG_FEED", "IG_STORY"] as const) {
        registerDestinationPlug({ kind, accepts: () => true, fieldsSchema: z.object({}).passthrough(), connectionNeeded: async () => false, publish: async () => ({ result: "waiting" }) });
      }
      picture = (await prisma.mediaAsset.create({ data: { orgId, kind: "IMAGE", ref: `https://media.test/ca-${RUN}`, source: "UPLOAD", state: "READY" }, select: { id: true } })).id;
    });

    afterAll(async () => {
      const { resetDestinationPlugs } = await import("@server/social/destinations");
      const { resetAfterSchedule } = await import("@server/social/after-schedule");
      resetDestinationPlugs();
      resetAfterSchedule();
    });

    /** The composer's schedule, now, as the route calls it. */
    async function scheduled(productIds: string[], destinations: Array<"IG_FEED" | "IG_STORY"> = ["IG_FEED"]) {
      const draft = await postService.createDraft(orgId, userId, { caption: "New in", mediaIds: [picture], productIds, destinations });
      const post = await postService.schedule(orgId, draft.id, { version: draft.version, caption: draft.caption, mediaIds: draft.mediaIds, productIds, destinations, at: null });
      return post;
    }

    /** Instagram published it: the platform's id on the feed destination, as instagram-publishing records it. */
    async function published(postId: string) {
      const mediaId = `media-${randomUUID()}`;
      await prisma.postDestination.updateMany({ where: { postId, kind: "IG_FEED" }, data: { state: "PUBLISHED", platformId: mediaId } });
      return mediaId;
    }

    const ruleOf = (postId: string) => prisma.commentRule.findFirst({ where: { orgId, postId } });

    it("a post scheduled to Instagram naming one product gets a rule, keyword SHOP and the product's DM; a 'shop 🙏' comment then gets the link (spec A1)", async () => {
      const abaya = await product("Black nidha abaya");
      const post = await scheduled([abaya.id]);
      expect(await ruleOf(post.id)).toMatchObject({ keyword: "SHOP", messageTemplate: "Here's the Black nidha abaya you asked about 👇", productIds: [abaya.id], paused: false, publicReply: false });

      const fact = commentFact(await published(post.id), "shop 🙏");
      await drain([fact]);
      const dms = await dmsTo(fact.personKey);
      expect(dms).toHaveLength(1);
      const text = await dmText(dms[0]!.id);
      expect(text.startsWith("Here's the Black nidha abaya you asked about 👇")).toBe(true);
      expect(text).toContain(`/product/${abaya.slug}`);
    });

    it("several products start with the shared words, an archived one is never named; no product, or only a story, makes no rule (D2, Q12, Q18)", async () => {
      const several = await scheduled([(await product()).id, (await product()).id]);
      expect((await ruleOf(several.id))?.messageTemplate).toBe("Here's what you asked about 👇");
      expect(await ruleOf((await scheduled([])).id)).toBeNull();
      const archived = await product("Old abaya");
      await prisma.product.update({ where: { id: archived.id }, data: { archivedAt: new Date() } });
      const kept = await product("New abaya");
      expect((await ruleOf((await scheduled([archived.id, kept.id])).id))?.messageTemplate).toBe("Here's the New abaya you asked about 👇");
      expect(await ruleOf((await scheduled([(await product()).id], ["IG_STORY"])).id)).toBeNull();
    });

    it("scheduling again keeps the rule as the shop left it: its words, and paused (D2)", async () => {
      const first = await scheduled([(await product()).id]);
      const rule = (await ruleOf(first.id))!;
      await prisma.commentRule.update({ where: { id: rule.id }, data: { messageTemplate: "My own words", paused: true } });
      await postService.schedule(orgId, first.id, { version: first.version, caption: first.caption, mediaIds: first.mediaIds, productIds: first.productIds, destinations: ["IG_FEED"], at: null });
      expect(await ruleOf(first.id)).toMatchObject({ id: rule.id, messageTemplate: "My own words", paused: true });
    });

    it("Pause sends nothing and keeps the settings; Resume answers new comments; a stale version is refused (spec A4, D5)", async () => {
      const post = await scheduled([(await product()).id]);
      const mediaId = await published(post.id);
      const rule = (await ruleOf(post.id))!;

      const paused = await rules.setPaused(orgId, rule.id, rule.version, true);
      expect(paused).toMatchObject({ paused: true, keyword: "SHOP", version: rule.version + 1 });
      expect(await rules.setPaused(orgId, rule.id, rule.version + 1, true)).toMatchObject({ paused: true, version: rule.version + 1 });
      const whilePaused = commentFact(mediaId, "SHOP");
      await drain([whilePaused]);
      expect(await dmsTo(whilePaused.personKey)).toHaveLength(0);

      await expect(rules.setPaused(orgId, rule.id, rule.version, false)).rejects.toMatchObject({ name: "ConflictError" });
      expect((await ruleOf(post.id))!.paused).toBe(true);
      const resumed = await rules.setPaused(orgId, rule.id, paused.version, false);
      expect(resumed.paused).toBe(false);
      expect(await ruleOf(post.id)).toMatchObject({ messageTemplate: rule.messageTemplate, productIds: rule.productIds });
      const afterResume = commentFact(mediaId, "SHOP");
      await drain([afterResume]);
      expect(await dmsTo(afterResume.personKey)).toHaveLength(1);

      await expect(rules.setPaused(orgId, "not-a-rule", 0, true)).rejects.toMatchObject({ name: "NotFoundError" });
      // Another shop cannot pause this one's rule, nor read its post's activity.
      await expect(rules.setPaused(fx.orgId, rule.id, resumed.version, true)).rejects.toMatchObject({ name: "NotFoundError" });
      expect((await ruleOf(post.id))!.paused).toBe(false);
      expect(await activity.forPost(fx.orgId, post.id)).toBeNull();
    });

    it("the post's activity: counts, the person and their words, the DM's own state, and too late (spec A5, R9, Q11, Q16)", async () => {
      const post = await scheduled([(await product()).id]);
      expect((await activity.forPost(orgId, post.id))).toMatchObject({ sentToday: 0, sentTotal: 0, answering: 0, matches: [] });
      const mediaId = await published(post.id);
      const sent = commentFact(mediaId, "shop 🙏", { personHandle: "ayesha" });
      const late = commentFact(mediaId, "SHOP", { occurredAt: new Date(Date.now() - 8 * DAY), personHandle: "rm" });
      await drain([sent, late]);

      const seen = (await activity.forPost(orgId, post.id))!;
      expect(seen).toMatchObject({ sentToday: 1, sentTotal: 1, answering: 1, rule: { keyword: "SHOP", paused: false } });
      const [dm] = await dmsTo(sent.personKey);
      const dmRow = await prisma.message.findUniqueOrThrow({ where: { id: dm!.id }, select: { conversationId: true } });
      expect(seen.matches.find((m) => m.outcome === "SENT")).toMatchObject({ personHandle: "ayesha", comment: "shop 🙏", conversationId: dmRow.conversationId, dmState: "QUEUED" });
      expect(seen.matches.find((m) => m.outcome === "TOO_LATE")).toMatchObject({ personHandle: "rm", dmState: null });

      await prisma.message.update({ where: { id: dm!.id }, data: { state: "SENT" } });
      expect((await activity.forPost(orgId, post.id))).toMatchObject({ answering: 0, matches: expect.arrayContaining([expect.objectContaining({ dmState: "SENT" })]) });
      expect(await activity.forPost(orgId, (await scheduled([])).id)).toBeNull();
    });
    describe("unit 3: the panel's save and the shop-wide rule", () => {
      const words = (over: Partial<import("@server/automations/automations.types").CommentRuleSaveInput> = {}) => ({
        version: null,
        keyword: "PRICE",
        messageTemplate: "Prices inside 👇",
        publicReply: true,
        publicReplyText: null,
        paused: false,
        ...over,
      });
      const shopWords = (over: Parameters<typeof words>[0] = {}, productIds: string[] = []) => ({ ...words(over), productIds });

      it("a draft's panel makes its rule with the post's products; scheduling keeps it as the shop wrote it (spec A1, Q21)", async () => {
        const abaya = await product("Panel abaya");
        const draft = await postService.createDraft(orgId, userId, { caption: "Soon", mediaIds: [picture], productIds: [abaya.id], destinations: ["IG_FEED"] });
        const saved = await rules.saveForPost(orgId, draft.id, words());
        expect(saved).toMatchObject({ postId: draft.id, keyword: "PRICE", messageTemplate: "Prices inside 👇", publicReply: true, publicReplyText: null, version: 0 });
        expect((await ruleOf(draft.id))!.productIds).toEqual([abaya.id]);
        await postService.schedule(orgId, draft.id, { version: draft.version, caption: draft.caption, mediaIds: draft.mediaIds, productIds: draft.productIds, destinations: ["IG_FEED"], at: null });
        expect(await ruleOf(draft.id)).toMatchObject({ id: saved.id, keyword: "PRICE", messageTemplate: "Prices inside 👇" });

        const fact = commentFact(await published(draft.id), "price?");
        await drain([fact]);
        const [dm] = await dmsTo(fact.personKey);
        expect(await dmText(dm!.id)).toContain(`/product/${abaya.slug}`);
      });

      it("a later save is compare-and-set: a stale version, or a second first save, is 409 and changes nothing; the panel's off is paused (D5, Q17)", async () => {
        const post = await scheduled([(await product()).id]);
        const rule = (await ruleOf(post.id))!;
        await expect(rules.saveForPost(orgId, post.id, words())).rejects.toMatchObject({ name: "ConflictError" });
        const off = await rules.saveForPost(orgId, post.id, words({ version: rule.version, paused: true, publicReplyText: "Check your DMs" }));
        expect(off).toMatchObject({ paused: true, publicReplyText: "Check your DMs", version: rule.version + 1 });
        await expect(rules.saveForPost(orgId, post.id, words({ version: rule.version, keyword: "STALE" }))).rejects.toMatchObject({ name: "ConflictError" });
        expect((await ruleOf(post.id))!.keyword).toBe("PRICE");
        // The default words are stored as null, so the default stays the default.
        expect(await rules.saveForPost(orgId, post.id, words({ version: off.version, publicReplyText: "Sent you a DM 📩" }))).toMatchObject({ publicReplyText: null });
      });

      it("another shop's post cannot be given a rule (R1)", async () => {
        const post = await scheduled([]);
        await expect(rules.saveForPost(fx.orgId, post.id, words())).rejects.toMatchObject({ name: "NotFoundError" });
        expect(await ruleOf(post.id)).toBeNull();
      });

      it("the shop-wide rule saved from Auto-replies answers a comment on a post made in the Instagram app (spec A3, R2, Q22)", async () => {
        const before = await rules.shopWide(orgId);
        const saved = await rules.saveShopWide(orgId, shopWords({ version: before.rule?.version ?? null, keyword: "ANYPOST", messageTemplate: "Our shop 👇 https://shop.test" }));
        expect(saved).toMatchObject({ postId: null, keyword: "ANYPOST", messageTemplate: "Our shop 👇 https://shop.test" });
        expect((await rules.shopWide(orgId)).rule).toMatchObject({ id: saved.id });

        const fact = commentFact(`app-media-${randomUUID()}`, "anypost!");
        await drain([fact]);
        const [dm] = await dmsTo(fact.personKey);
        expect(await dmText(dm!.id)).toBe("Our shop 👇 https://shop.test");
      });

      it("the shop-wide rule names the products the shop picked: only its own, an archived one dropped (ux journey 4, Q24)", async () => {
        const abaya = await product("Shop-wide abaya");
        const gone = await product("Shop-wide gone");
        await prisma.product.update({ where: { id: gone.id }, data: { archivedAt: new Date() } });
        const theirs = await prisma.product.create({
          data: { name: "Not ours", slug: `ca-x-${randomUUID()}`, description: "fixture", price: 100, thumbnail: "https://example.invalid/x.webp", weight: 0.5, categoryId: fx.categoryId, orgId: fx.orgId },
          select: { id: true },
        });
        const before = await rules.shopWide(orgId);
        const version = before.rule?.version ?? null;
        for (const refused of [[theirs.id], [abaya.id, theirs.id], ["no-such-product"]]) {
          await expect(rules.saveShopWide(orgId, shopWords({ version, keyword: "PICKED" }, refused))).rejects.toMatchObject({ status: 400, field: "productIds" });
        }
        expect((await rules.shopWide(orgId)).rule?.version ?? null).toBe(version);

        // A duplicate is one pick; one archived since it was picked is dropped, not refused, so a retry can land.
        const saved = await rules.saveShopWide(orgId, shopWords({ version, keyword: "PICKED", messageTemplate: "Our pick 👇" }, [abaya.id, abaya.id, gone.id]));
        expect(await prisma.commentRule.findUnique({ where: { id: saved.id }, select: { productIds: true } })).toEqual({ productIds: [abaya.id] });
        expect((await rules.shopWide(orgId)).products).toEqual([{ id: abaya.id, name: "Shop-wide abaya" }]);

        const fact = commentFact(`app-media-${randomUUID()}`, "picked");
        await drain([fact]);
        const [dm] = await dmsTo(fact.personKey);
        expect(await dmText(dm!.id)).toContain(`/product/${abaya.slug}`);
        // A product archived after the pick is not shown as picked (R8).
        await prisma.product.update({ where: { id: abaya.id }, data: { archivedAt: new Date() } });
        expect((await rules.shopWide(orgId)).products).toEqual([]);
        await prisma.product.deleteMany({ where: { id: theirs.id } });
      });

      it("a shop with no shop-wide rule is offered words with its shop's link; its first save makes the one rule (R2, Q22)", async () => {
        const other = await prisma.org.create({ data: { code: `CA2-${RUN}`, handle: `ca2${RUN}`, name: "Other shop", email: `ca2-${RUN}@example.invalid` }, select: { id: true } });
        try {
          const offered = await rules.shopWide(other.id);
          expect(offered.rule).toBeNull();
          const first = await rules.saveShopWide(other.id, shopWords({ messageTemplate: offered.suggested }));
          expect(first).toMatchObject({ postId: null, version: 0 });
          await expect(rules.saveShopWide(other.id, shopWords())).rejects.toMatchObject({ name: "ConflictError" });
          expect(await prisma.commentRule.count({ where: { orgId: other.id } })).toBe(1);
        } finally {
          await prisma.commentRule.deleteMany({ where: { orgId: other.id } });
          await prisma.org.delete({ where: { id: other.id } });
        }
      });
    });
  });
});
