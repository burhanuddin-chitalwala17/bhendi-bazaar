import { describe, expect, it } from "vitest";

import { CONSENT_REPLY_COPY, KEYWORD, readKeyword } from "@server/audience/consent-keywords";

describe("consent keywords (consent-core D3, Q5, Q9)", () => {
  it("reads each keyword alone, trimmed and case-folded, in English and Hindi (spec A1)", () => {
    for (const word of ["YES", " yes ", "Haan", "हाँ", "हां", "START"]) expect(readKeyword(word, null)).toBe(KEYWORD.OPT_IN);
    for (const word of ["STOP", "stop\n", "Unsubscribe", "बंद", "रोको"]) expect(readKeyword(word, null)).toBe(KEYWORD.STOP);
    expect(readKeyword("HINDI", null)).toBe(KEYWORD.HINDI);
    expect(readKeyword("english", null)).toBe(KEYWORD.ENGLISH);
  });

  it("does nothing for a keyword inside a sentence (spec A1, hazard: a word inside a sentence)", () => {
    for (const text of ["don't stop sending", "stop sending the wrong size", "yes please", "STOP!", "yes yes", "", null]) {
      expect(readKeyword(text, "ORG-ABCDE")).toBeNull();
    }
  });

  it("takes the shop's code after the word, as the store button pre-fills it, and no other second word (audience Q10)", () => {
    expect(readKeyword("YES ORG-ABCDE", "ORG-ABCDE")).toBe(KEYWORD.OPT_IN);
    expect(readKeyword("yes org-abcde", "ORG-ABCDE")).toBe(KEYWORD.OPT_IN);
    expect(readKeyword("YES ORG-ZZZZZ", "ORG-ABCDE")).toBeNull();
    expect(readKeyword("YES ORG-ABCDE", null)).toBeNull();
  });

  it("has every confirming reply in both languages, naming the shop (ux.md copy deck)", () => {
    expect(CONSENT_REPLY_COPY.HI.optedIn("Niqab Boutique")).toBe("अब आपको Niqab Boutique से ऑफ़र मिलेंगे। रोकने के लिए कभी भी STOP भेजें।");
    expect(CONSENT_REPLY_COPY.EN.stopped("Niqab Boutique")).toBe("You won't get offers from Niqab Boutique. Reply START to get them again.");
  });
});
