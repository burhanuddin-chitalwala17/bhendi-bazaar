import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buttonOf, decide, DEFAULT_KEYWORDS, matchQuestion, type DecideInput } from "@server/automations/auto-reply-rules";
import { autoReplySettingsChange, MAX_AUTOMATIC_PER_HOUR, QUESTION, QUESTIONS, TALK_BUTTON, questionButton } from "@server/automations/auto-replies.types";

/** enquiry-autoreplies D2, D5: the decision table and the matcher, every branch. */

const NOW = new Date("2026-12-01T17:30:00Z"); // 11 pm IST
const ALL = QUESTIONS.map((id) => ({ id, keywords: DEFAULT_KEYWORDS[id] }));

function input(over: { message?: Partial<DecideInput["message"]>; conversation?: Partial<DecideInput["conversation"]>; settings?: Partial<DecideInput["settings"]> } = {}): DecideInput {
  return {
    message: { text: "hi", buttonPayload: null, ...over.message },
    conversation: { isDm: true, firstFromPerson: true, botPausedUntil: null, needsYou: false, greetingPending: false, automaticInLastHour: 0, ...over.conversation },
    settings: { enabled: true, greetingOn: true, offered: ALL, ...over.settings },
    now: NOW,
  };
}

describe("decide (enquiry-autoreplies D2)", () => {
  it("greets a buyer's first message (spec A1)", () => {
    expect(decide(input())).toEqual({ kind: "GREET" });
  });

  it("answers a tapped question at once, from the button (spec A2)", () => {
    expect(decide(input({ message: { text: "Is COD available?", buttonPayload: questionButton(QUESTION.COD) } }))).toEqual({ kind: "ANSWER", question: "COD" });
  });

  it("answers a question by its words, first message or not (R5)", () => {
    expect(decide(input({ message: { text: "cash on delivery hai?" } }))).toEqual({ kind: "ANSWER", question: "COD" });
    expect(decide(input({ message: { text: "kab milega?" }, conversation: { firstFromPerson: false } }))).toEqual({ kind: "ANSWER", question: "DELIVERY" });
  });

  it("hands over when the buyer taps Talk to the shop, even with every question off (spec A3)", () => {
    expect(decide(input({ message: { buttonPayload: TALK_BUTTON }, settings: { offered: [] } }))).toEqual({ kind: "HANDOVER", reason: "asked" });
  });

  it("stays quiet while a member's pause holds, and answers once it has passed (spec A4)", () => {
    expect(decide(input({ conversation: { botPausedUntil: new Date(NOW.getTime() + 1) } }))).toEqual({ kind: "QUIET", reason: "paused" });
    expect(decide(input({ conversation: { botPausedUntil: NOW } }))).toEqual({ kind: "GREET" });
  });

  it("hands a message nothing matches to the shop (spec A6)", () => {
    expect(decide(input({ message: { text: "is the blue one in XL?" }, conversation: { firstFromPerson: false } }))).toEqual({ kind: "HANDOVER", reason: "unmatched" });
  });

  it("hands over only once: a chat already marked Needs you stays quiet (hazard: a loop)", () => {
    expect(decide(input({ message: { text: "hello?" }, conversation: { firstFromPerson: false, needsYou: true } }))).toEqual({ kind: "QUIET", reason: "handed_over" });
  });

  it("answers a buyer typing fast once: later messages wait for the pending greeting (hazard)", () => {
    expect(decide(input({ message: { text: "hi" }, conversation: { firstFromPerson: false, greetingPending: true } }))).toEqual({ kind: "QUIET", reason: "greeting_pending" });
  });

  it("stops at the loop limit, buttons included (hazard: two bots)", () => {
    const flooded = { conversation: { automaticInLastHour: MAX_AUTOMATIC_PER_HOUR } };
    expect(decide(input(flooded))).toEqual({ kind: "QUIET", reason: "loop_limit" });
    expect(decide(input({ ...flooded, message: { buttonPayload: TALK_BUTTON } }))).toEqual({ kind: "QUIET", reason: "loop_limit" });
    expect(decide(input({ conversation: { automaticInLastHour: MAX_AUTOMATIC_PER_HOUR - 1 } }))).toEqual({ kind: "GREET" });
  });

  it("is quiet when off and in a comment thread (R1)", () => {
    expect(decide(input({ settings: { enabled: false } }))).toEqual({ kind: "QUIET", reason: "off" });
    expect(decide(input({ conversation: { isDm: false } }))).toEqual({ kind: "QUIET", reason: "not_a_dm" });
  });

  it("never answers a question that is not offered (R4), by button or by words", () => {
    const noCod = { settings: { offered: ALL.filter((q) => q.id !== QUESTION.COD) } };
    expect(decide(input({ ...noCod, message: { text: "cod?", buttonPayload: questionButton(QUESTION.COD) }, conversation: { firstFromPerson: false } }))).toEqual({ kind: "HANDOVER", reason: "unmatched" });
  });

  it("with the greeting switched off, a first hello is the shop's", () => {
    expect(decide(input({ settings: { greetingOn: false } }))).toEqual({ kind: "HANDOVER", reason: "unmatched" });
  });
});

describe("matchQuestion (D5)", () => {
  it("matches whole words and phrases in English, Hindi and Hinglish", () => {
    expect(matchQuestion("COD available?", ALL)).toBe("COD");
    expect(matchQuestion("क्या कैश ऑन डिलीवरी है", ALL)).toBe("COD");
    expect(matchQuestion("return policy kya hai", ALL)).toBe("RETURNS");
    expect(matchQuestion("डिलीवरी कब मिलेगा", ALL)).toBe("DELIVERY");
    expect(matchQuestion("shop kahan hai", ALL)).toBe("WHERE");
    expect(matchQuestion("How to order?", ALL)).toBe("HOW_TO_ORDER");
  });

  it("does not match inside a word, nor a phrase split apart", () => {
    expect(matchQuestion("codename", ALL)).toBeNull();
    expect(matchQuestion("where is my order", ALL)).toBeNull();
    expect(matchQuestion("order, how to say", ALL)).toBeNull();
    expect(matchQuestion(null, ALL)).toBeNull();
  });

  it("uses only the shop's list when it has one", () => {
    expect(matchQuestion("cod", [{ id: QUESTION.COD, keywords: ["nakad"] }])).toBeNull();
    expect(matchQuestion("nakad chalega?", [{ id: QUESTION.COD, keywords: ["nakad"] }])).toBe("COD");
  });
});

describe("buttonOf", () => {
  it("reads only our own payloads", () => {
    expect(buttonOf(TALK_BUTTON)).toEqual({ talk: true });
    expect(buttonOf(questionButton(QUESTION.WHERE))).toEqual({ talk: false, question: "WHERE" });
    expect(buttonOf("AR:Q:NOPE")).toBeNull();
    expect(buttonOf("AR:OTHER")).toBeNull();
    expect(buttonOf("STOP")).toBeNull();
    expect(buttonOf(null)).toBeNull();
  });
});

describe("a settings save (Invariant 4)", () => {
  it("refuses more than four starter questions, a long greeting and unknown fields (ux.md Refused)", () => {
    expect(autoReplySettingsChange.safeParse({ version: 0, starterQuestions: [...QUESTIONS] }).success).toBe(false);
    expect(autoReplySettingsChange.safeParse({ version: 0, greetingEn: "x".repeat(1_025) }).success).toBe(false);
    expect(autoReplySettingsChange.safeParse({ version: 0, orgId: "other" }).success).toBe(false);
    expect(autoReplySettingsChange.safeParse({ version: 0, enabled: true, starterQuestions: ["COD", "WHERE"] }).success).toBe(true);
  });
});

describe("the migration (D1)", () => {
  it("caps starter questions at four in the database too (Q6)", () => {
    const sql = readFileSync("prisma/migrations/20261201120000_enquiry_autoreplies/migration.sql", "utf8");
    expect(sql).toMatch(/CHECK \(cardinality\("starterQuestions"\) <= 4\)/);
  });
});
