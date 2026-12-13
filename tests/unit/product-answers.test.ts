import { describe, expect, it } from "vitest";
import { decide, type DecideInput } from "@server/automations/auto-reply-rules";
import { AUTO_DECISION, PRODUCT_STATE, backInStockButton, productButton } from "@server/automations/auto-replies.types";
import { buttonOf } from "@server/automations/auto-reply-rules";
import { asksAboutProduct, buttonTitle, productCard, productSlugsIn, rankWhichOne } from "@server/automations/product-answers";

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
    product: { asked: true, productId: "P1", candidates: [] },
    now: new Date(),
    ...over,
  });
  it("answers the one product in view, before the greeting (spec A1)", () => {
    expect(decide(input())).toEqual({ kind: AUTO_DECISION.PRODUCT, productId: "P1", tapped: false });
  });
  it("never guesses: no product in view is not a product answer (Q1)", () => {
    expect(decide(input({ product: { asked: true, productId: null, candidates: [] } })).kind).toBe(AUTO_DECISION.GREET);
  });
  it("a common question still wins, and a member's pause still holds (R8)", () => {
    expect(decide(input({ message: { text: "is cod available", buttonPayload: null } }))).toEqual({ kind: AUTO_DECISION.ANSWER, question: "COD" });
    const paused = input({ conversation: { ...input().conversation, botPausedUntil: new Date(Date.now() + 60_000) } });
    expect(decide(paused).kind).toBe(AUTO_DECISION.QUIET);
  });
  it("no product or several in view offers which-one, at most three (spec A4, D4, Q5)", () => {
    const which = decide(input({ product: { asked: true, productId: null, candidates: ["A", "B", "C", "D"] } }));
    expect(which).toEqual({ kind: AUTO_DECISION.WHICH_ONE, productIds: ["A", "B", "C"] });
    expect(decide(input({ message: { text: "hello", buttonPayload: null }, product: { asked: false, productId: null, candidates: ["A"] } })).kind).toBe(AUTO_DECISION.GREET);
  });
  it("a tapped product is answered, and a back-in-stock tap is kept (D4, D5)", () => {
    expect(decide(input({ message: { text: "Kurta", buttonPayload: productButton("P9") } }))).toEqual({ kind: AUTO_DECISION.PRODUCT, productId: "P9", tapped: true });
    expect(decide(input({ message: { text: "Notify me", buttonPayload: backInStockButton("P9") } }))).toEqual({ kind: AUTO_DECISION.BACK_IN_STOCK, productId: "P9" });
  });
  it("a product button is nothing where product answers do not run (Try it)", () => {
    expect(decide(input({ message: { text: null, buttonPayload: productButton("P9") }, product: undefined })).kind).toBe(AUTO_DECISION.GREET);
  });
});

describe("product buttons (D4, D5)", () => {
  it("reads only a plain id back", () => {
    expect(buttonOf(productButton("cm1abc_-9"))).toEqual({ talk: false, product: "cm1abc_-9" });
    expect(buttonOf(backInStockButton("cm1abc"))).toEqual({ talk: false, backInStock: "cm1abc" });
    expect(buttonOf("AR:P:")).toBeNull();
    expect(buttonOf("AR:P:a b")).toBeNull();
    expect(buttonOf(`AR:B:${"x".repeat(65)}`)).toBeNull();
  });
  it("cuts a long name to the 20-character cap with an ellipsis (Q7)", () => {
    expect(buttonTitle("Cotton kurta")).toBe("Cotton kurta");
    expect(buttonTitle("Cotton kurta, indigo blue")).toBe("Cotton kurta, indig…");
    expect([...buttonTitle("Cotton kurta, indigo blue")].length).toBe(20);
  });
});

describe("which-one's ranking (spec A4, D4)", () => {
  const recent = [
    { id: "new", name: "Black abaya" },
    { id: "mid", name: "Indigo cotton kurta" },
    { id: "old", name: "Silk dupatta" },
    { id: "older", name: "Kurta set" },
  ];
  it("puts the products sharing the message's words first, then the most recent, three at most", () => {
    expect(rankWhichOne("kurta price?", recent)).toEqual(["mid", "older", "new"]);
    expect(rankWhichOne("cotton kurta kitna", recent)).toEqual(["mid", "older", "new"]);
    expect(rankWhichOne("price?", recent)).toEqual(["new", "mid", "old"]);
    expect(rankWhichOne(null, [])).toEqual([]);
  });
});

describe("the out-of-stock card offers back-in-stock (D5)", () => {
  it("is a reply with no Buy link", () => {
    const text = productCard({ name: "Abaya", listPaise: 100_00, pricePaise: 100_00, inStock: [], buyUrl: null, pageUrl: "https://p", auctionUrl: null, state: PRODUCT_STATE.OUT_OF_STOCK });
    expect(text).toBe("Abaya · ₹100 · Out of stock right now\nSee details: https://p");
  });
});
