/**
 * Automatic replies against a real database (social-selling/enquiry-autoreplies units 1 to 3): the settings, the
 * sink's decision over what the inbox stored, what it sends through a fake WhatsApp source (buttons included), the
 * starter questions, the settings tab and Try it.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isDisposableDb } from "../helpers/test-db";
import type { ConversationRef, ConversationSource, OutgoingMessage, ReplyButton } from "@server/channels/conversation-source.types";
import type { FactOf } from "@server/shared/social-events/facts";

const RUN = Date.now();
const SHOP_PHONE_ID = `EA-PHONE-${RUN}`;

describe.skipIf(!isDisposableDb)("enquiry auto-replies (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let replies: typeof import("@server/automations/auto-reply.service").autoReplyService;
  let intake: typeof import("@server/inbox/inbox-intake.service").inboxIntake;
  let orgId = "";
  let wa = "";
  let userId = "";
  const SELF = [SHOP_PHONE_ID];
  let send: typeof import("@server/inbox/inbox-send.service").inboxSendService;
  let messaging: typeof import("@server/campaigns/messaging-settings.service").messagingSettingsService;

  const sends: OutgoingMessage[] = [];
  const typing: ConversationRef[] = [];
  const starters: Array<{ connectionId: string; items: readonly ReplyButton[] }> = [];
  const fake: ConversationSource = {
    platform: "whatsapp",
    window: () => ({ state: "open", closesAt: null }),
    async send(message) {
      sends.push(message);
      return { platformMessageId: `wamid-out-${randomUUID()}` };
    },
    markRead: async () => undefined,
    typing: async (conversation) => void typing.push(conversation),
    fetchMedia: async () => ({ bytes: Buffer.alloc(0), mimeType: null }),
    actions: () => [],
    setStarterQuestions: async (connectionId, items) => void starters.push({ connectionId, items }),
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ autoReplyService: replies } = await import("@server/automations/auto-reply.service"));
    ({ inboxIntake: intake } = await import("@server/inbox/inbox-intake.service"));
    ({ inboxSendService: send } = await import("@server/inbox/inbox-send.service"));
    ({ messagingSettingsService: messaging } = await import("@server/campaigns/messaging-settings.service"));
    const { registerConversationSource, resetConversationSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerConversationSource(fake);
    orgId = (
      await prisma.org.create({ data: { code: `EA-${RUN}`, handle: `ea${RUN}`, name: "Niqab Boutique", email: `ea-${RUN}@example.invalid` }, select: { id: true } })
    ).id;
    wa = (
      await prisma.channelConnection.create({
        data: { orgId, channel: "whatsapp", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `EA-WABA-${RUN}`, externalPhoneId: SHOP_PHONE_ID },
        select: { id: true },
      })
    ).id;
    await prisma.orgProfile.create({ data: { orgId, location: "Bhendi Bazaar, Mumbai", returnsPreset: "EXCHANGE_7_DAY" } });
    userId = (await prisma.user.create({ data: { email: `ea-member-${RUN}@example.invalid`, name: "Farida" }, select: { id: true } })).id;
  });

  beforeEach(() => {
    sends.length = 0;
    typing.length = 0;
    starters.length = 0;
  });

  afterAll(async () => {
    const { registerBuiltSources, resetConversationSources } = await import("@server/channels/conversation-source.service");
    resetConversationSources();
    registerBuiltSources();
    await prisma.messagingSettings.deleteMany({ where: { orgId } });
    await prisma.orgFeature.deleteMany({ where: { orgId } });
    await prisma.$executeRawUnsafe(`DELETE FROM pgboss.job WHERE data->'payload'->>'orgId' = $1`, orgId);
    await prisma.adminLog.deleteMany({ where: { resourceId: orgId } });
    await prisma.autoReplyPending.deleteMany({ where: { orgId } });
    await prisma.autoReplySettings.deleteMany({ where: { orgId } });
    await prisma.conversation.deleteMany({ where: { orgId } });
    await prisma.channelConnection.deleteMany({ where: { orgId } });
    await prisma.orgDataKey.deleteMany({ where: { orgId } });
    await prisma.org.deleteMany({ where: { id: orgId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  function message(personKey: string, text: string | null, over: Partial<FactOf<"inbound-message">> = {}): FactOf<"inbound-message"> {
    return {
      kind: "inbound-message",
      key: `ev-${randomUUID()}`,
      connectionId: wa,
      platform: "whatsapp",
      occurredAt: new Date(),
      personKey,
      personScopedId: null,
      personName: "Ayesha",
      personHandle: null,
      personPhone: null,
      messageId: `wamid-${randomUUID()}`,
      messageKind: over.buttonPayload ? "button" : "text",
      text,
      attachments: [],
      replyTo: null,
      buttonPayload: null,
      storyRef: null,
      productRetailerId: null,
      referral: null,
      unsupportedLabel: null,
      coordinates: null,
      ...over,
    };
  }

  /** The inbox stores it first (A-D7), then automations decide. */
  async function arrive(fact: FactOf<"inbound-message">) {
    await intake.messages([fact], true);
    return replies.decideFor(orgId, SELF, fact);
  }

  it("is off for a new shop, every reply pre-filled (R1, Q1)", async () => {
    const settings = await replies.settings(orgId);
    expect(settings).toMatchObject({ enabled: false, greetingOn: true, version: 0, starterQuestions: [] });
    expect(settings.greeting.en).toContain("Welcome to {shop}");
    expect(settings.questions.map((q) => q.id)).toEqual(["COD", "RETURNS", "DELIVERY", "WHERE", "HOW_TO_ORDER"]);
    expect(await arrive(message(`P-${randomUUID()}`, "hi"))).toBeNull();
  });

  it("saves against the version it saw; a stale save is refused and audited only when it lands", async () => {
    const on = await replies.save(orgId, userId, { version: 0, enabled: true, starterQuestions: ["COD"] });
    expect(on).toMatchObject({ enabled: true, version: 1, starterQuestions: ["COD"] });
    await expect(replies.save(orgId, userId, { version: 0, enabled: false })).rejects.toMatchObject({ name: "ConflictError" });
    await expect(replies.save(orgId, userId, { version: 1, starterQuestions: ["COD", "WHERE", "RETURNS", "DELIVERY", "HOW_TO_ORDER"] })).rejects.toMatchObject({ name: "ZodError" });
    await expect(replies.save(orgId, userId, { version: 1, starterQuestions: ["COD", "COD"] })).rejects.toMatchObject({ name: "ZodError" });
    expect(await prisma.adminLog.count({ where: { resourceId: orgId, action: "AUTO_REPLIES_SAVED" } })).toBe(1);
    expect((await replies.settings(orgId)).enabled).toBe(true);
  });

  it("a save of one part keeps the others the shop set", async () => {
    const { version } = await replies.settings(orgId);
    const a = await replies.save(orgId, userId, { version, parts: { greeting: { enabled: false }, questions: { WHERE: { keywords: ["dukaan"] } } } });
    const b = await replies.save(orgId, userId, { version: a.version, parts: { questions: { COD: { enabled: false } } } });
    expect(b.greetingOn).toBe(false);
    expect(b.questions.find((q) => q.id === "WHERE")?.keywords).toEqual(["dukaan"]);
    expect(b.questions.find((q) => q.id === "COD")?.enabled).toBe(false);
    await replies.save(orgId, userId, { version: b.version, parts: { greeting: { enabled: true }, questions: { COD: { enabled: true }, WHERE: {} } } });
  });

  it("greets a first message, then hands an unmatched second one to the shop once (spec A1, A6)", async () => {
    const person = `P-${randomUUID()}`;
    const first = await arrive(message(person, "hi"));
    expect(first?.decision).toEqual({ kind: "GREET" });
    expect(await arrive(message(person, "is the blue one in XL?"))).toMatchObject({ decision: { kind: "HANDOVER", reason: "unmatched" } });
    await prisma.conversation.update({ where: { id: first!.conversationId }, data: { needsYou: true } });
    expect(await arrive(message(person, "hello??"))).toMatchObject({ decision: { kind: "QUIET", reason: "handed_over" } });
  });

  it("answers a tapped COD button and Talk to the shop at once (spec A2, A3)", async () => {
    const { version } = await replies.settings(orgId);
    await replies.save(orgId, userId, { version, parts: { questions: { COD: { wording: "Yes, cash on delivery across India." } } } });
    const person = `P-${randomUUID()}`;
    expect(await arrive(message(person, "Cash on delivery", { buttonPayload: "AR:Q:COD" }))).toMatchObject({ decision: { kind: "ANSWER", question: "COD" } });
    expect(await arrive(message(person, "Talk to the shop", { buttonPayload: "AR:TALK" }))).toMatchObject({ decision: { kind: "HANDOVER", reason: "asked" } });
  });

  it("stays quiet in a chat a member answered within the pause (spec A4)", async () => {
    const person = `P-${randomUUID()}`;
    const first = await arrive(message(person, "hi"));
    await prisma.conversation.update({ where: { id: first!.conversationId }, data: { botPausedUntil: new Date(Date.now() + 12 * 3_600_000) } });
    expect(await arrive(message(person, "cod?"))).toMatchObject({ decision: { kind: "QUIET", reason: "paused" } });
  });

  it("waits for a pending greeting rather than answering every message of a burst (hazard)", async () => {
    const person = `P-${randomUUID()}`;
    const first = await arrive(message(person, "hi"));
    await prisma.autoReplyPending.create({ data: { conversationId: first!.conversationId, orgId, dueAt: new Date(Date.now() + 30_000) } });
    expect(await arrive(message(person, "hi"))).toMatchObject({ decision: { kind: "QUIET", reason: "greeting_pending" } });
  });

  it("greets exactly one of two messages that arrive in the same instant", async () => {
    const person = `P-${randomUUID()}`;
    const at = new Date();
    const a = message(person, "hi", { occurredAt: at });
    const b = message(person, "hello", { occurredAt: at });
    await intake.messages([a, b], true);
    const kinds = [(await replies.decideFor(orgId, SELF, a))?.decision.kind, (await replies.decideFor(orgId, SELF, b))?.decision.kind];
    expect(kinds.filter((k) => k === "GREET")).toHaveLength(1);
  });

  it("stops after the hour's limit of automatic replies in one chat (hazard: two bots)", async () => {
    const person = `P-${randomUUID()}`;
    const first = await arrive(message(person, "hi"));
    await prisma.message.createMany({
      data: Array.from({ length: 10 }, (_, i) => ({
        conversationId: first!.conversationId,
        orgId,
        direction: "OUT",
        author: "AUTOMATIC",
        kind: "TEXT",
        dedupeKey: `ea-auto-${RUN}-${person}-${i}`,
        state: "SENT",
        sentAt: new Date(),
      })),
    });
    expect(await arrive(message(person, "cod?"))).toMatchObject({ decision: { kind: "QUIET", reason: "loop_limit" } });
  });

  it("never answers the shop's own number, and refuses a message the inbox never stored", async () => {
    expect(await arrive(message(SHOP_PHONE_ID, "hi"))).toBeNull();
    await expect(replies.decideFor(orgId, SELF, message(`P-${randomUUID()}`, "hi"))).rejects.toMatchObject({ name: "PermanentFactError" });
  });

  it("runs as the sink after the inbox's, and a drain handing it again is harmless", async () => {
    const fact = message(`P-${randomUUID()}`, "hi");
    await intake.messages([fact], true);
    await replies.messages([fact]);
    await replies.messages([fact]);
    expect((await replies.decideFor(orgId, SELF, fact))?.decision).toEqual({ kind: "GREET" });
  });

  /** The sink's whole run, then every automatic reply it queued taken to the fake source; their texts. */
  async function sink(fact: FactOf<"inbound-message">): Promise<string[]> {
    await intake.messages([fact], true);
    await replies.messages([fact]);
    return deliverQueued();
  }

  async function deliverQueued(): Promise<string[]> {
    const rows = await prisma.message.findMany({ where: { orgId, author: "AUTOMATIC", state: "QUEUED" }, select: { id: true } });
    for (const row of rows) await send.deliver(orgId, row.id);
    return sends.map((s) => s.text ?? "");
  }

  async function conversationOf(fact: FactOf<"inbound-message">) {
    const row = await prisma.message.findFirst({ where: { orgId, platformMessageId: fact.messageId }, select: { conversation: { select: { id: true, needsYou: true, needsYouReason: true, botPausedUntil: true } } } });
    return row!.conversation;
  }

  /** The greeting job's payload, as the sink enqueued it with its pending row. */
  async function greetingFor(fact: FactOf<"inbound-message">) {
    const { id } = await conversationOf(fact);
    const pending = await prisma.autoReplyPending.findUnique({ where: { conversationId: id } });
    return pending && { orgId, conversationId: id, platform: "whatsapp" as const, messageId: fact.messageId, dueAt: pending.dueAt.toISOString(), language: "en" as const };
  }

  /** A chat whose greeting has gone: the person's next message is decided on its own. */
  async function greeted(person: string): Promise<void> {
    const hi = message(person, "hi");
    await sink(hi);
    await replies.greet((await greetingFor(hi))!);
    await deliverQueued();
    sends.length = 0;
  }

  describe("sending (unit 2)", () => {
    const TEN_TO_NINE = { open: "10:00", close: "21:00" };
    /** 2026-12-01, a Tuesday, at 11 pm IST. */
    const ELEVEN_PM = new Date("2026-12-01T23:00:00+05:30");

    beforeAll(async () => {
      await messaging.setHours(orgId, userId, { MON: TEN_TO_NINE, TUE: TEN_TO_NINE, WED: TEN_TO_NINE, THU: TEN_TO_NINE, FRI: TEN_TO_NINE, SAT: TEN_TO_NINE, SUN: null });
    });

    it("at 11 pm shows typing, waits the delay, then greets with the away line (spec A1)", async () => {
      const fact = message(`P-${randomUUID()}`, "hi");
      const before = Date.now();
      expect(await sink(fact)).toEqual([]);
      expect(typing).toHaveLength(1);
      const payload = await greetingFor(fact);
      const delayMs = new Date(payload!.dueAt).getTime() - before;
      expect(delayMs).toBeGreaterThanOrEqual(29_000);
      expect(delayMs).toBeLessThan(40_000);
      expect(await replies.greet(payload!, ELEVEN_PM)).toBe(true);
      expect(await deliverQueued()).toEqual(["Hi Ayesha! Welcome to Niqab Boutique 🌙 How can we help?\n\nWe're closed now and reply from 10 am tomorrow."]);
      expect(await prisma.autoReplyPending.count({ where: { conversationId: payload!.conversationId, settledAt: null } })).toBe(0);
      // A retried job after the send finds its row settled and sends nothing more.
      expect(await replies.greet(payload!, ELEVEN_PM)).toBe(false);
    });

    it("a member replying within the delay cancels the greeting (spec A1)", async () => {
      const fact = message(`P-${randomUUID()}`, "hi");
      await sink(fact);
      const payload = await greetingFor(fact);
      await send.send(orgId, userId, payload!.conversationId, { clientId: randomUUID(), text: "Salaam! How can I help?" });
      expect(await replies.greet(payload!)).toBe(false);
      expect(await prisma.message.count({ where: { conversationId: payload!.conversationId, author: "AUTOMATIC" } })).toBe(0);
      expect(await prisma.autoReplyPending.count({ where: { conversationId: payload!.conversationId, settledAt: null } })).toBe(0);
    });

    it("a greeting whose replies were switched off during the delay is not sent (R1)", async () => {
      const fact = message(`P-${randomUUID()}`, "hi");
      await sink(fact);
      const payload = await greetingFor(fact);
      const { version } = await replies.settings(orgId);
      const off = await replies.save(orgId, userId, { version, enabled: false });
      expect(await replies.greet(payload!)).toBe(false);
      await replies.save(orgId, userId, { version: off.version, enabled: true });
      expect(await prisma.message.count({ where: { conversationId: payload!.conversationId, author: "AUTOMATIC" } })).toBe(0);
    });

    it("a retried greeting whose row outlived the send sends once, and a re-handed first message shows no second typing", async () => {
      const fact = message(`P-${randomUUID()}`, "hi");
      await sink(fact);
      const payload = (await greetingFor(fact))!;
      expect(await replies.greet(payload)).toBe(true);
      // The settle was lost: the job runs again over the same row.
      await prisma.autoReplyPending.update({ where: { conversationId: payload.conversationId }, data: { settledAt: null } });
      await replies.greet(payload);
      expect(await prisma.message.count({ where: { conversationId: payload.conversationId, author: "AUTOMATIC" } })).toBe(1);
      typing.length = 0;
      await replies.messages([fact]);
      expect(typing).toHaveLength(0);
      expect(await prisma.autoReplyPending.count({ where: { conversationId: payload.conversationId, settledAt: null } })).toBe(0);
    });

    it("an automatic send is refused under the lock once a member's reply has paused the chat (spec A1, A4)", async () => {
      const fact = message(`P-${randomUUID()}`, "hi");
      await sink(fact);
      const { id } = await conversationOf(fact);
      await send.send(orgId, userId, id, { clientId: randomUUID(), text: "Here!" });
      await expect(send.sendAutomatic({ orgId, conversationId: id, key: `race-${RUN}`, text: "Hi!", unlessPaused: true })).rejects.toMatchObject({ name: "ConflictError" });
      expect(await prisma.message.count({ where: { conversationId: id, author: "AUTOMATIC" } })).toBe(0);
    });

    it("a chat handed to a person during the delay is not greeted after (R6)", async () => {
      const person = `P-${randomUUID()}`;
      const fact = message(person, "hi");
      await sink(fact);
      const payload = (await greetingFor(fact))!;
      await sink(message(person, "Talk to the shop", { buttonPayload: "AR:TALK" }));
      expect(await replies.greet(payload)).toBe(false);
    });

    it("a burst of first messages greets once (hazard: a buyer typing fast)", async () => {
      const person = `P-${randomUUID()}`;
      const a = message(person, "hi");
      await sink(a);
      await sink(message(person, "hello?"));
      await sink(a);
      expect(typing).toHaveLength(1);
    });

    /** The greeting the chat's row holds, sent as its job would; then how many greetings the chat has had. */
    async function greetPending(fact: FactOf<"inbound-message">): Promise<number> {
      const payload = await greetingFor(fact);
      if (payload) await replies.greet(payload);
      await deliverQueued();
      return prisma.message.count({ where: { conversationId: (await conversationOf(fact)).id, author: "AUTOMATIC", dedupeKey: { endsWith: ":greet" } } });
    }

    it("an older message arriving after the greeting went is not greeted again (enquiry Q17)", async () => {
      const person = `P-${randomUUID()}`;
      const older = message(person, "hi", { occurredAt: new Date(Date.now() - 60_000) });
      const newer = message(person, "salaam", { occurredAt: new Date() });
      await sink(newer);
      expect(await greetPending(newer)).toBe(1);
      typing.length = 0;
      // Long after, too: a settled row is never stale.
      const { id } = await conversationOf(newer);
      await prisma.autoReplyPending.update({ where: { conversationId: id }, data: { dueAt: new Date(Date.now() - 3_600_000) } });
      // It looks first too: it was sent before the one that was greeted.
      await sink(older);
      expect(typing).toHaveLength(0);
      expect(await greetPending(older)).toBe(1);
    });

    it("two messages arriving out of order at once are greeted once (enquiry Q17)", async () => {
      const person = `P-${randomUUID()}`;
      const older = message(person, "hi", { occurredAt: new Date(Date.now() - 60_000) });
      const newer = message(person, "salaam", { occurredAt: new Date() });
      await intake.messages([newer], true);
      await Promise.all([replies.messages([newer]), (async () => { await intake.messages([older], true); await replies.messages([older]); })()]);
      expect(await greetPending(newer)).toBe(1);
      // A drain handing either again after the greeting went greets no more.
      await Promise.all([replies.messages([older]), replies.messages([newer])]);
      expect(await greetPending(older)).toBe(1);
      expect(typing).toHaveLength(1);
    });

    it("a greeting whose row was lost after the send and went stale is not sent again (enquiry Q17)", async () => {
      const person = `P-${randomUUID()}`;
      const older = message(person, "hi", { occurredAt: new Date(Date.now() - 60_000) });
      const newer = message(person, "salaam", { occurredAt: new Date() });
      await sink(newer);
      expect(await greetPending(newer)).toBe(1);
      const { id } = await conversationOf(newer);
      await prisma.autoReplyPending.update({ where: { conversationId: id }, data: { settledAt: null, dueAt: new Date(Date.now() - 3_600_000) } });
      typing.length = 0;
      await sink(older);
      expect(typing).toHaveLength(0);
      expect(await greetPending(older)).toBe(1);
    });

    it("a greeting dropped in its delay is the chat's one chance: a late older message is not greeted (enquiry Q17)", async () => {
      const person = `P-${randomUUID()}`;
      const older = message(person, "hi", { occurredAt: new Date(Date.now() - 60_000) });
      const newer = message(person, "salaam", { occurredAt: new Date() });
      await sink(newer);
      const payload = (await greetingFor(newer))!;
      await send.send(orgId, userId, payload.conversationId, { clientId: randomUUID(), text: "Salaam! How can I help?" });
      expect(await replies.greet(payload)).toBe(false);
      await prisma.conversation.update({ where: { id: payload.conversationId }, data: { botPausedUntil: null } });
      typing.length = 0;
      await sink(older);
      expect(typing).toHaveLength(0);
      expect(await greetPending(older)).toBe(0);
    });

    it("answers a tapped Cash on delivery from the shop's own words, at once (spec A2)", async () => {
      const { version } = await replies.settings(orgId);
      await replies.save(orgId, userId, { version, parts: { questions: { COD: { wording: "Yes, cash on delivery across India." } } } });
      const fact = message(`P-${randomUUID()}`, "Cash on delivery", { buttonPayload: "AR:Q:COD" });
      expect(await sink(fact)).toEqual(["Yes, cash on delivery across India."]);
      // The drain handing it again sends nothing more.
      await replies.messages([fact]);
      expect(await deliverQueued()).toHaveLength(1);
    });

    it("answers returns from the shop's settings, read live (R4)", async () => {
      expect(await sink(message(`P-${randomUUID()}`, "exchange possible?"))).toEqual(["Returns: 7-day exchange only."]);
      await prisma.orgProfile.update({ where: { orgId }, data: { returnsPreset: "NO_RETURNS" } });
      sends.length = 0;
      expect(await sink(message(`P-${randomUUID()}`, "refund?"))).toEqual(["Returns: No returns on this shop."]);
      await prisma.orgProfile.update({ where: { orgId }, data: { returnsPreset: "EXCHANGE_7_DAY" } });
    });

    it("never offers delivery, which no setting answers: the message goes to the shop (R4, Q8)", async () => {
      const person = `P-${randomUUID()}`;
      await greeted(person);
      const fact = message(person, "delivery kitne din?");
      const texts = await sink(fact);
      expect(texts).toHaveLength(1);
      expect(texts[0]).toMatch(/^Thanks! Someone from the shop will reply/);
      expect(await conversationOf(fact)).toMatchObject({ needsYou: true, needsYouReason: "unanswerable" });
    });

    it("Talk to the shop marks Needs you and tells the buyer when (spec A3)", async () => {
      const fact = message(`P-${randomUUID()}`, "Talk to the shop", { buttonPayload: "AR:TALK" });
      const texts = await sink(fact);
      expect(texts).toHaveLength(1);
      expect(texts[0]).toMatch(/^Thanks! Someone from the shop will reply (as soon as they can|from .+)\.$/);
      expect(await conversationOf(fact)).toMatchObject({ needsYou: true, needsYouReason: "handover" });
    });

    it("a message nothing answers is left for the shop, marked Needs you, told once (spec A6)", async () => {
      const person = `P-${randomUUID()}`;
      await greeted(person);
      const first = message(person, "is the blue one in XL?");
      expect(await sink(first)).toHaveLength(1);
      expect(await conversationOf(first)).toMatchObject({ needsYou: true, needsYouReason: "unanswerable" });
      expect(await sink(message(person, "hello??"))).toHaveLength(1);
    });

    it("after a member replies, automatic replies wait the shop's own pause (spec A4, Q5, Q7)", async () => {
      const current = await messaging.get(orgId);
      const { howOftenDay, howOftenWeek, greetingDelaySeconds, alertsPerProductPerDay } = current;
      await messaging.setAdvanced(orgId, userId, { howOftenDay, howOftenWeek, greetingDelaySeconds, alertsPerProductPerDay, botPauseHours: 2 });
      const person = `P-${randomUUID()}`;
      const first = message(person, "hi");
      await sink(first);
      const { id } = await conversationOf(first);
      const before = Date.now();
      await send.send(orgId, userId, id, { clientId: randomUUID(), text: "Here!" });
      const { botPausedUntil } = await conversationOf(first);
      expect(botPausedUntil!.getTime() - before).toBeGreaterThanOrEqual(2 * 3_600_000 - 1_000);
      expect(botPausedUntil!.getTime() - before).toBeLessThan(2 * 3_600_000 + 60_000);
      sends.length = 0;
      expect(await sink(message(person, "exchange?"))).toEqual([]);
    });
  });
  describe("buttons, starter questions, the tab and Try it (unit 3)", () => {
    const COD_WORDS = "Yes, cash on delivery across Mumbai.";

    beforeAll(async () => {
      const { version } = await replies.settings(orgId);
      await replies.save(orgId, userId, { version, enabled: true, parts: { questions: { COD: { wording: COD_WORDS } } } });
    });

    it("the greeting goes with a button per answerable question and Talk to the shop (spec A1, R3, Q9)", async () => {
      const fact = message(`P-${randomUUID()}`, "hi");
      await sink(fact);
      expect(await replies.greet((await greetingFor(fact))!)).toBe(true);
      await deliverQueued();
      const greeting = sends.at(-1)!;
      expect(greeting.buttons?.map((b) => b.title)).toEqual(["Cash on delivery", "Returns", "Where we are", "How to order", "Talk to the shop"]);
      expect(greeting.buttons?.map((b) => b.payload)).toEqual(["AR:Q:COD", "AR:Q:RETURNS", "AR:Q:WHERE", "AR:Q:HOW_TO_ORDER", "AR:TALK"]);
      // Delivery has no answer (Q8): never a button.
      expect(greeting.buttons?.some((b) => b.title === "Delivery")).toBe(false);
    });

    it("an answer and the handover go without buttons", async () => {
      const person = `P-${randomUUID()}`;
      await greeted(person);
      await sink(message(person, null, { buttonPayload: "AR:Q:COD" }));
      expect(sends.at(-1)).toMatchObject({ text: COD_WORDS });
      expect(sends.at(-1)!.buttons ?? []).toEqual([]);
    });

    it("sets the picked starter questions that can be answered, and tapping one is answered (spec A5, R8)", async () => {
      await prisma.orgFeature.upsert({ where: { orgId_feature: { orgId, feature: "social_selling" } }, create: { orgId, feature: "social_selling", enabled: true }, update: { enabled: true } });
      const { version } = await replies.settings(orgId);
      await replies.save(orgId, userId, { version, starterQuestions: ["DELIVERY", "COD", "WHERE"] });
      const [{ n }] = await prisma.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(*) AS "n" FROM pgboss.job WHERE "data"->>'type' = 'automations.starter-questions' AND "data"->'payload'->>'orgId' = ${orgId}`;
      expect(Number(n)).toBeGreaterThan(0);
      expect(await replies.pushStarterQuestions(orgId)).toBe(1);
      expect(starters.at(-1)).toEqual({ connectionId: wa, items: [{ payload: "AR:Q:COD", title: "Cash on delivery" }, { payload: "AR:Q:WHERE", title: "Where we are" }] });
      // A starter question's tap arrives as its payload, before any greeting: answered at once.
      expect(await sink(message(`P-${randomUUID()}`, "Cash on delivery", { buttonPayload: "AR:Q:COD" }))).toEqual([COD_WORDS]);
    });

    it("a run that read an older save sets again once its call has landed, so the newest list wins (Q11)", async () => {
      const { version } = await replies.settings(orgId);
      let saved = false;
      fake.setStarterQuestions = async (connectionId, items) => {
        starters.push({ connectionId, items });
        // A newer save lands while this run's call is in flight.
        if (!saved) {
          saved = true;
          await replies.save(orgId, userId, { version, starterQuestions: ["WHERE"] });
        }
      };
      await replies.pushStarterQuestions(orgId);
      fake.setStarterQuestions = async (connectionId, items) => void starters.push({ connectionId, items });
      expect(starters.at(-1)?.items).toEqual([{ payload: "AR:Q:WHERE", title: "Where we are" }]);
    });

    it("clears the starter questions while replies are off or Social selling is not held (R1)", async () => {
      await prisma.orgFeature.update({ where: { orgId_feature: { orgId, feature: "social_selling" } }, data: { enabled: false } });
      await replies.pushStarterQuestions(orgId);
      expect(starters.at(-1)?.items).toEqual([]);
      await prisma.orgFeature.update({ where: { orgId_feature: { orgId, feature: "social_selling" } }, data: { enabled: true } });
      const { version } = await replies.settings(orgId);
      const off = await replies.save(orgId, userId, { version, enabled: false });
      await replies.pushStarterQuestions(orgId);
      expect(starters.at(-1)?.items).toEqual([]);
      await replies.save(orgId, userId, { version: off.version, enabled: true });
    });

    it("Try it answers like the real thing and sends nothing (D8)", async () => {
      const before = await prisma.message.count({ where: { orgId } });
      const hi = await replies.tryIt(orgId, { text: "hi", button: null, first: true, handedOver: false });
      expect(hi.replies).toHaveLength(1);
      expect(hi.replies[0].text).toContain("Welcome to Niqab Boutique");
      expect(hi.replies[0].buttons.at(-1)).toEqual({ payload: "AR:TALK", title: "Talk to the shop" });
      expect(hi.waitSeconds).toBeGreaterThan(0);
      const cod = await replies.tryIt(orgId, { text: null, button: "AR:Q:COD", first: false, handedOver: false });
      expect(cod).toEqual({ replies: [{ text: COD_WORDS, buttons: [] }], waitSeconds: null, handedOver: false });
      const talk = await replies.tryIt(orgId, { text: null, button: "AR:TALK", first: false, handedOver: false });
      expect(talk.handedOver).toBe(true);
      expect(talk.replies[0].text).toMatch(/^Thanks! Someone from the shop will reply/);
      expect((await replies.tryIt(orgId, { text: "anything else", button: null, first: false, handedOver: true })).replies).toEqual([]);
      expect(await prisma.message.count({ where: { orgId } })).toBe(before);
      expect(sends).toEqual([]);
    });

    it("Try it answers before the shop turns replies on (ux journey 8)", async () => {
      const { version } = await replies.settings(orgId);
      const off = await replies.save(orgId, userId, { version, enabled: false });
      const cod = await replies.tryIt(orgId, { text: null, button: "AR:Q:COD", first: false, handedOver: false });
      await replies.save(orgId, userId, { version: off.version, enabled: true });
      expect(cod.replies).toEqual([{ text: COD_WORDS, buttons: [] }]);
    });

    it("the tab reads each answer's source live, the hours, the week's figures and what is connected (ux)", async () => {
      const tab = await replies.tab(orgId);
      const by = Object.fromEntries(tab.questions.map((q) => [q.id, q]));
      expect(by.DELIVERY).toMatchObject({ source: "own_words", answer: null });
      expect(by.COD).toMatchObject({ source: "own_words", answer: COD_WORDS });
      expect(by.RETURNS.source).toBe("return_policy");
      expect(by.WHERE.answer).toContain("Bhendi Bazaar, Mumbai");
      expect(tab.hoursLine).toBe("Mon–Sat 10 am–9 pm");
      expect(tab.awayLine).toBe("We're closed now and reply from 10 am.");
      expect(tab.preview.buttons.at(-1)?.title).toBe("Talk to the shop");
      expect(tab.connected).toEqual({ instagram: false, whatsapp: true });
      expect(tab.week.answered).toBeGreaterThan(0);
      expect(tab.week.handedOver).toBeGreaterThan(0);
    });

    it("the week's figures count only replies the platform took", async () => {
      const person = `P-${randomUUID()}`;
      await greeted(person);
      const before = (await replies.tab(orgId)).week.answered;
      const cod = message(person, null, { buttonPayload: "AR:Q:COD" });
      await intake.messages([cod], true);
      await replies.messages([cod]);
      expect((await replies.tab(orgId)).week.answered).toBe(before);
      await deliverQueued();
      expect((await replies.tab(orgId)).week.answered).toBe(before + 1);
    });

    it("the wait and the pause chips save to Messaging settings, only their values (Q7, Q12)", async () => {
      const tab = await replies.saveTiming(orgId, userId, { greetingDelaySeconds: 60, botPauseHours: 2 });
      expect(tab).toMatchObject({ greetingDelaySeconds: 60, botPauseHours: 2 });
      expect(await messaging.get(orgId)).toMatchObject({ greetingDelaySeconds: 60, botPauseHours: 2 });
      await expect(replies.saveTiming(orgId, userId, { botPauseHours: 5 })).rejects.toMatchObject({ name: "ZodError" });
      await replies.saveTiming(orgId, userId, { greetingDelaySeconds: 30 });
    });
  });
});
