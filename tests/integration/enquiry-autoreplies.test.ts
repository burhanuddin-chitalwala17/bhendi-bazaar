/**
 * Automatic replies against a real database (social-selling/enquiry-autoreplies unit 1): the settings' defaults and
 * versioned save, and the inbound-message sink's decision over what the inbox stored. Nothing is sent in this unit.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isDisposableDb } from "../helpers/test-db";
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

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ autoReplyService: replies } = await import("@server/automations/auto-reply.service"));
    ({ inboxIntake: intake } = await import("@server/inbox/inbox-intake.service"));
    orgId = (
      await prisma.org.create({ data: { code: `EA-${RUN}`, handle: `ea${RUN}`, name: "Niqab Boutique", email: `ea-${RUN}@example.invalid` }, select: { id: true } })
    ).id;
    wa = (
      await prisma.channelConnection.create({
        data: { orgId, channel: "whatsapp", state: "CONNECTED", accessToken: "sealed-placeholder", externalAccountId: `EA-WABA-${RUN}`, externalPhoneId: SHOP_PHONE_ID },
        select: { id: true },
      })
    ).id;
    userId = (await prisma.user.create({ data: { email: `ea-member-${RUN}@example.invalid`, name: "Farida" }, select: { id: true } })).id;
  });

  afterAll(async () => {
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
});
