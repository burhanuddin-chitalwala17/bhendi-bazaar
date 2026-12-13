/**
 * social-posts' screens, their pure rules (ai-images/social-posts unit 4; ux.md journeys 1, 2, 4, 5; Q49):
 * the window's start from the post, the Add words picks, where a drafted caption goes, and the price note.
 */
import { describe, expect, it } from "vitest";

import { letteringPicks, socialSource, socialStart } from "@/components/content/social-picture";
import { placeCaption, priceNote } from "@/components/social/caption-view";
import { LETTERING_ROLE, type LetteringChipDto } from "@server/content/lettering.types";
import { STYLED_ASPECT } from "@server/content/enhancement.types";

const chips: LetteringChipDto[] = [
  { role: LETTERING_ROLE.PRICE, productId: "p1", text: "₹1,299" },
  { role: LETTERING_ROLE.OFFER, productId: "p1", text: "20% off" },
  { role: LETTERING_ROLE.SHOP, productId: null, text: "Niqab Boutique" },
];

describe("Make a picture from the composer (spec A1)", () => {
  it("starts in the post's shape with its products' photos to follow, the first product first (spec A1)", () => {
    const start = socialStart({ aspect: STYLED_ASPECT.PORTRAIT, referenceRefs: ["https://a/1.jpg", "https://a/2.jpg"], lettering: chips });
    expect(start).toEqual({ aspect: STYLED_ASPECT.PORTRAIT, refs: ["https://a/1.jpg", "https://a/2.jpg"] });
  });

  it("follows the first picture as the photo and the rest as references; none is no source", () => {
    expect(socialSource(["https://a/1.jpg", "https://a/2.jpg"])).toEqual({ sourceRef: "https://a/1.jpg", referenceRefs: ["https://a/2.jpg"] });
    expect(socialSource([])).toBeNull();
  });
});

describe("Add words (spec A5, Q55)", () => {
  it("sends picks by role, never the price as text (spec A5)", () => {
    const picks = letteringPicks(chips, new Set([0, 2]), "");
    expect(picks).toEqual([{ role: LETTERING_ROLE.PRICE, productId: "p1" }, { role: LETTERING_ROLE.SHOP }]);
    expect(JSON.stringify(picks)).not.toContain("1,299");
  });

  it("adds the shop's own words trimmed, and nothing for blank words", () => {
    expect(letteringPicks(chips, new Set([1]), "  Eid sale ")).toEqual([
      { role: LETTERING_ROLE.OFFER, productId: "p1" },
      { role: LETTERING_ROLE.OWN, text: "Eid sale" },
    ]);
    expect(letteringPicks(chips, new Set(), "   ")).toEqual([]);
  });
});

describe("Write a caption (spec A3)", () => {
  it("fills an empty caption and asks before replacing one the shop wrote (spec A3)", () => {
    expect(placeCaption("", "New words #abaya")).toEqual({ ask: false, caption: "New words #abaya" });
    expect(placeCaption("  ", "New words")).toEqual({ ask: false, caption: "New words" });
    expect(placeCaption("Mine", "New words").ask).toBe(true);
  });

  it("Add below keeps the shop's words and puts the draft under them", () => {
    expect(placeCaption("Mine", "New words", "below").caption).toBe("Mine\n\nNew words");
    expect(placeCaption("Mine", "New words", "replace").caption).toBe("New words");
  });
});

describe("Price changed (spec A4)", () => {
  it("says what the caption states and what the product costs now (spec A4)", () => {
    expect(priceNote([{ productId: "p1", wasPaise: 129_900, nowPaise: 119_900, rewritable: true }])).toEqual({
      was: "₹1,299",
      now: "₹1,199",
      rewritable: true,
    });
  });

  it("is quiet while every price still holds, and cannot be swapped when any change is not rewritable (Q52)", () => {
    expect(priceNote([])).toBeNull();
    expect(
      priceNote([
        { productId: "p1", wasPaise: 129_900, nowPaise: 119_900, rewritable: true },
        { productId: "p2", wasPaise: 99_900, nowPaise: 89_900, rewritable: false },
      ])?.rewritable,
    ).toBe(false);
  });
});
