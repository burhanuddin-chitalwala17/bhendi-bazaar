// social-selling/comment-automations D3 and Q4: whether a comment holds the keyword, and what the DM
// says, as pure rules. The integration suite proves the claim and the send against Postgres.
import { describe, expect, it } from "vitest";

import { composeCommentDm, isKeyword, matchesKeyword, tokensOf } from "@server/automations/comment-rules";

describe("matchesKeyword (D3, R3, Q3)", () => {
  const cases: Array<[string, string, boolean]> = [
    ["shop 🙏", "SHOP", true],
    ["SHOP!", "SHOP", true],
    ["Shop🙏🙏", "SHOP", true],
    ["shop", "shop", true],
    ["bhai SHOP karo please", "SHOP", true],
    ["#shop", "SHOP", true],
    ["@shop.", "SHOP", true],
    ["shöp", "SHOP", true],
    ["ＳＨＯＰ", "SHOP", true],
    ["😍😍shop😍😍", "SHOP", true],
    ["price?\nshop", "SHOP", true],
    ["shopping", "SHOP", false],
    ["workshop", "SHOP", false],
    ["sh op", "SHOP", false],
    ["shop2", "SHOP", false],
    ["", "SHOP", false],
    ["🙏🙏", "SHOP", false],
    ["abaya2 chahiye", "abaya2", true],
    ["abaya 2", "abaya2", false],
    ["LINK bhejo", "link", true],
    ["kitne ka hai?", "SHOP", false],
    ["दुकान", "दुकान", true],
    ["दुकान 🙏", "दुकान", true],
    ["दुकानें", "दुकान", false],
    ["दकन", "दुकान", false],
  ];

  it.each(cases)("%j against %j is %s", (text, keyword, expected) => {
    expect(matchesKeyword(text, keyword)).toBe(expected);
  });

  it("splits on anything that is not a letter or a digit, marks stripped and case folded", () => {
    expect(tokensOf("Café-SHOP, 2 baar!!")).toEqual(["cafe", "shop", "2", "baar"]);
  });
});

describe("isKeyword (Q3)", () => {
  it.each([
    ["SHOP", true],
    ["ab", true],
    ["a", false],
    ["abcdefghijklmnopqrstu", false],
    ["abcdefghijklmnopqrst", true],
    ["sh op", false],
    ["shop!", false],
    ["abaya2", true],
    ["दुकान", true],
  ])("%j is a keyword: %s", (keyword, expected) => {
    expect(isKeyword(keyword)).toBe(expected);
  });
});

describe("composeCommentDm (Q4, decisions Q14)", () => {
  const abaya = { name: "Black nidha abaya", buyUrl: "https://shop.example/l/s/abc", pageUrl: "https://shop.example/product/black-nidha" };

  it("puts each product's name, Buy now and See details after the shop's words", () => {
    const text = composeCommentDm("Here's the Black nidha abaya you asked about 👇", [abaya]);
    expect(text).toBe(
      "Here's the Black nidha abaya you asked about 👇\n\nBlack nidha abaya\nBuy now: https://shop.example/l/s/abc\nSee details: https://shop.example/product/black-nidha",
    );
  });

  it("leaves out Buy now when no checkout link could be made, keeping the page", () => {
    expect(composeCommentDm("Here 👇", [{ ...abaya, buyUrl: null }])).toBe("Here 👇\n\nBlack nidha abaya\nSee details: https://shop.example/product/black-nidha");
  });

  it("is the shop's words alone when the rule names no product", () => {
    expect(composeCommentDm("DM us your size!", [])).toBe("DM us your size!");
  });

  it("never runs past Instagram's 1,000 characters: the products that do not fit are left out", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ ...abaya, name: `Abaya ${i}` }));
    const text = composeCommentDm("x".repeat(700), many);
    expect(text.length).toBeLessThanOrEqual(1000);
    expect(text.startsWith("x".repeat(700))).toBe(true);
    expect(text).toContain("Abaya 0");
  });
});
