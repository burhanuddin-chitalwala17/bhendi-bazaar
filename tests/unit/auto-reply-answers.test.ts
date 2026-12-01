import { describe, expect, it } from "vitest";
import { answerFor, awayPreview, greetingButtons, greetingText, hoursLine, sourceOf, starterButtons, handoverText, languageOf, offeredQuestions, openingOf, sourcedAnswer, type AnswerSources } from "@server/automations/auto-reply-answers";
import { DEFAULT_KEYWORDS } from "@server/automations/auto-reply-rules";
import { QUESTIONS, type AutoReplyQuestion } from "@server/automations/auto-replies.types";
import type { ShopHours } from "@server/campaigns/campaigns.types";

const TEN_TO_NINE = { open: "10:00", close: "21:00" };
const MON_SAT: ShopHours = { MON: TEN_TO_NINE, TUE: TEN_TO_NINE, WED: TEN_TO_NINE, THU: TEN_TO_NINE, FRI: TEN_TO_NINE, SAT: TEN_TO_NINE, SUN: null };
/** An instant given as IST wall time. 2026-12-01 is a Tuesday. */
const ist = (isoLocal: string) => new Date(`${isoLocal}+05:30`);

const SOURCES: AnswerSources = { shopName: "Niqab Boutique", storeUrl: "https://example.test/store/niqab", location: "Bhendi Bazaar, Mumbai", returnsPreset: "EXCHANGE_7_DAY", promiseNote: null };
const NONE: AnswerSources = { shopName: null, storeUrl: null, location: null, returnsPreset: null, promiseNote: null };
const questions = (over: Partial<Record<string, Partial<AutoReplyQuestion>>> = {}): AutoReplyQuestion[] =>
  QUESTIONS.map((id) => ({ id, enabled: true, keywords: DEFAULT_KEYWORDS[id], wording: null, ...over[id] }));

describe("shop hours in IST (spec A1, Q2)", () => {
  it("is open inside the day's hours and closed at its close", () => {
    expect(openingOf(MON_SAT, ist("2026-12-01T10:00:00"))).toEqual({ open: true, from: null });
    expect(openingOf(MON_SAT, ist("2026-12-01T20:59:00"))).toEqual({ open: true, from: null });
    expect(openingOf(MON_SAT, ist("2026-12-01T21:00:00")).open).toBe(false);
  });

  it("at 11 pm says tomorrow's opening; before opening says today's; over a closed day names the day", () => {
    expect(openingOf(MON_SAT, ist("2026-12-01T23:00:00"))).toEqual({ open: false, from: "10 am tomorrow" });
    expect(openingOf(MON_SAT, ist("2026-12-01T08:15:00"))).toEqual({ open: false, from: "10 am" });
    expect(openingOf(MON_SAT, ist("2026-12-05T22:00:00"))).toEqual({ open: false, from: "10 am on Monday" });
    expect(openingOf({ ...MON_SAT, WED: { open: "10:30", close: "13:00" } }, ist("2026-12-01T23:00:00")).from).toBe("10:30 am tomorrow");
  });

  it("promises no time a shop with no hours has not set", () => {
    const closed = Object.fromEntries(Object.keys(MON_SAT).map((d) => [d, null])) as ShopHours;
    expect(openingOf(closed, ist("2026-12-01T12:00:00"))).toEqual({ open: false, from: null });
    expect(handoverText({ open: false, from: null })).toBe("Thanks! Someone from the shop will reply as soon as they can.");
  });
});

describe("the greeting and the handover line (spec A1, A3)", () => {
  const greeting = { en: "Hi {name}! Welcome to {shop} 🌙 How can we help?", hi: "नमस्ते {name}! {shop} में आपका स्वागत है" };

  it("fills the name and the shop, and adds the away line outside hours (spec A1)", () => {
    const text = greetingText({ greeting, language: "en", personName: "Ayesha", shopName: "Niqab Boutique", ...openingOf(MON_SAT, ist("2026-12-01T23:00:00")) });
    expect(text).toBe("Hi Ayesha! Welcome to Niqab Boutique 🌙 How can we help?\n\nWe're closed now and reply from 10 am tomorrow.");
    expect(greetingText({ greeting, language: "en", personName: null, shopName: null, open: true, from: null })).toBe("Hi there! Welcome to our shop 🌙 How can we help?");
  });

  it("greets in Hindi a buyer who wrote in Devanagari (Q10)", () => {
    expect(languageOf("नमस्ते")).toBe("hi");
    expect(languageOf("namaste")).toBe("en");
    expect(languageOf(null)).toBe("en");
    expect(greetingText({ greeting, language: "hi", personName: "Ayesha", shopName: "Niqab", open: true, from: null })).toBe("नमस्ते Ayesha! Niqab में आपका स्वागत है");
  });

  it("tells a handed-over buyer when the shop opens (spec A3)", () => {
    expect(handoverText({ open: false, from: "10 am tomorrow" })).toBe("Thanks! Someone from the shop will reply from 10 am tomorrow.");
    expect(handoverText({ open: true, from: null })).toBe("Thanks! Someone from the shop will reply as soon as they can.");
  });
});

describe("answers from the shop's own settings (spec A2, R4, Q3, Q8)", () => {
  it("draws returns, address and how to order from the shop's settings", () => {
    expect(sourcedAnswer("RETURNS", SOURCES)).toBe("Returns: 7-day exchange only.");
    expect(sourcedAnswer("RETURNS", { ...SOURCES, promiseNote: "Unworn, with tags." })).toBe("Returns: 7-day exchange only. Unworn, with tags.");
    expect(sourcedAnswer("WHERE", SOURCES)).toBe("You'll find us at Bhendi Bazaar, Mumbai.");
    expect(sourcedAnswer("HOW_TO_ORDER", SOURCES)).toContain("https://example.test/store/niqab");
  });

  it("never invents COD or delivery: only the shop's own words answer them", () => {
    expect(sourcedAnswer("COD", SOURCES)).toBeNull();
    expect(sourcedAnswer("DELIVERY", SOURCES)).toBeNull();
    expect(answerFor({ id: "COD", wording: "Yes, cash on delivery across India." }, SOURCES)).toBe("Yes, cash on delivery across India.");
  });

  it("offers only questions switched on and with an answer", () => {
    expect(offeredQuestions(questions(), SOURCES).map((q) => q.id)).toEqual(["RETURNS", "WHERE", "HOW_TO_ORDER"]);
    expect(offeredQuestions(questions({ WHERE: { enabled: false }, COD: { wording: "Yes." } }), SOURCES).map((q) => q.id)).toEqual(["COD", "RETURNS", "HOW_TO_ORDER"]);
    expect(offeredQuestions(questions(), NONE)).toEqual([]);
  });
});

describe("buttons and the profile's starter questions (unit 3; spec A1, A5, R3, R8, D7)", () => {
  it("the greeting's buttons are the answerable questions, then always Talk to the shop", () => {
    expect(greetingButtons([{ id: "COD" }, { id: "WHERE" }])).toEqual([
      { payload: "AR:Q:COD", title: "Cash on delivery" },
      { payload: "AR:Q:WHERE", title: "Where we are" },
      { payload: "AR:TALK", title: "Talk to the shop" },
    ]);
    expect(greetingButtons([])).toEqual([{ payload: "AR:TALK", title: "Talk to the shop" }]);
  });

  it("every label fits WhatsApp's 20 characters", () => {
    for (const button of greetingButtons(QUESTIONS.map((id) => ({ id })))) expect(button.title.length).toBeLessThanOrEqual(20);
  });

  it("starter questions are the picked ones that can be answered, in the shop's order; none while off", () => {
    const offered = [{ id: "COD" as const }, { id: "RETURNS" as const }];
    expect(starterButtons({ enabled: true, picked: ["RETURNS", "DELIVERY", "COD"], offered }).map((b) => b.payload)).toEqual(["AR:Q:RETURNS", "AR:Q:COD"]);
    expect(starterButtons({ enabled: false, picked: ["RETURNS"], offered })).toEqual([]);
  });
});

describe("the settings tab's lines (unit 3; ux journeys 3, 4)", () => {
  it("runs days with the same hours together", () => {
    expect(hoursLine(MON_SAT)).toBe("Mon–Sat 10 am–9 pm");
    expect(hoursLine({ ...MON_SAT, WED: null, SUN: { open: "11:30", close: "14:00" } })).toBe("Mon–Tue 10 am–9 pm, Thu–Sat 10 am–9 pm, Sun 11:30 am–2 pm");
    expect(hoursLine({ MON: null, TUE: null, WED: null, THU: null, FRI: null, SAT: null, SUN: null })).toBeNull();
  });

  it("previews the away line from the week's first opening, and promises no time without hours", () => {
    expect(awayPreview(MON_SAT)).toBe("We're closed now and reply from 10 am.");
    expect(awayPreview({ MON: null, TUE: null, WED: null, THU: null, FRI: null, SAT: null, SUN: null })).toBeNull();
  });

  it("names where each answer comes from: COD and delivery only from the shop's own words (Q8)", () => {
    expect(QUESTIONS.map(sourceOf)).toEqual(["own_words", "return_policy", "own_words", "address", "store"]);
  });
});
