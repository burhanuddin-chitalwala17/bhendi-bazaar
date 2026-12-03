import { describe, expect, it } from "vitest";
import { decide, type DecideInput } from "@server/automations/auto-reply-rules";
import { AUTO_DECISION, PRODUCT_STATE } from "@server/automations/auto-replies.types";
import { asksAboutProduct, productCard, productSlugsIn } from "@server/automations/product-answers";

/** social-selling/product-answers unit 1: intent (D2), product links (D1), the card (D3) and where it sits in `decide`. */

describe("a product question (D2)", () => {
  it.each(["price?", "Price pls", "kitna hai", "rate kya hai", "available?", "L hai?", "M", "size chart?", "कीमत बताओ", "DM price"])("asks: %s", (text) => {
    expect(asksAboutProduct(text)).toBe(true);
  });
  it.each(["hi", "I'm interested", "thanks", "is it pure cotton?", "nice colour", null])("does not ask: %s", (text) => {
    expect(asksAboutProduct(text)).toBe(false);
  });
});

describe("a product link (D1)", () => {
  it("names our own product pages, once each, and ignores other sites", () => {
    const text = "this one https://shop.example/product/kurta-1 and https://shop.example/product/kurta-1/ or https://other.example/product/x https://shop.example/c/x/y";
    expect(productSlugsIn(text, "https://shop.example")).toEqual(["kurta-1"]);
    expect(productSlugsIn(null, "https://shop.example")).toEqual([]);
  });
});

describe("the card (D3, ux copy deck)", () => {
  const base = { name: "Cotton kurta, indigo", listPaise: 119_900, pricePaise: 89_900, inStock: ["S", "M", "L"], buyUrl: "https://b", pageUrl: "https://p", auctionUrl: null };
  it("shows the offer beside the list price, the sizes in stock and both links (spec A1, A3)", () => {
    expect(productCard({ ...base, state: PRODUCT_STATE.IN_STOCK })).toBe("Cotton kurta, indigo · ₹899 (was ₹1,199) · In stock: S, M, L\nBuy now: https://b\nSee details: https://p");
  });
  it("shows one price without an offer", () => {
    expect(productCard({ ...base, pricePaise: 119_900, inStock: [], state: PRODUCT_STATE.IN_STOCK })).toBe("Cotton kurta, indigo · ₹1,199 · In stock\nBuy now: https://b\nSee details: https://p");
  });
  it("out of stock offers no Buy", () => {
    expect(productCard({ ...base, inStock: [], state: PRODUCT_STATE.OUT_OF_STOCK })).toBe("Cotton kurta, indigo · ₹899 (was ₹1,199) · Out of stock right now\nSee details: https://p");
  });
  it("held by an auction says it is not for sale (spec A3)", () => {
    expect(productCard({ ...base, state: PRODUCT_STATE.AUCTION, auctionUrl: "https://a" })).toBe("This piece is in an auction right now and not for sale.\nSee auction: https://a");
  });
});

describe("decide with a product in view", () => {
  const input = (over: Partial<DecideInput> = {}): DecideInput => ({
    message: { text: "price?", buttonPayload: null },
    conversation: { isDm: true, firstFromPerson: true, botPausedUntil: null, needsYou: false, greetingPending: false, automaticInLastHour: 0 },
    settings: { enabled: true, greetingOn: true, offered: [{ id: "COD", keywords: ["cod"] }] },
    product: { asked: true, productId: "P1" },
    now: new Date(),
    ...over,
  });
  it("answers the one product in view, before the greeting (spec A1)", () => {
    expect(decide(input())).toEqual({ kind: AUTO_DECISION.PRODUCT, productId: "P1" });
  });
  it("never guesses: no product in view is not a product answer (Q1)", () => {
    expect(decide(input({ product: { asked: true, productId: null } })).kind).toBe(AUTO_DECISION.GREET);
  });
  it("a common question still wins, and a member's pause still holds (R8)", () => {
    expect(decide(input({ message: { text: "is cod available", buttonPayload: null } }))).toEqual({ kind: AUTO_DECISION.ANSWER, question: "COD" });
    const paused = input({ conversation: { ...input().conversation, botPausedUntil: new Date(Date.now() + 60_000) } });
    expect(decide(paused).kind).toBe(AUTO_DECISION.QUIET);
  });
});
