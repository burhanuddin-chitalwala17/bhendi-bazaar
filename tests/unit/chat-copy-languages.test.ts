/**
 * The chat's own sentences exist in the five languages and read the same everywhere (listing-chat D8, Q15, A7). The words are
 * written with the build, so these tests hold what a machine can: nothing missing, the same fill-ins in every language, nothing too
 * long for a phone. That the words read well is the five-language check an owner-run release item holds (handoff/listing-chat-u6.md).
 */
import { describe, expect, it } from "vitest";
import { CHAT_LANGUAGE, CHAT_SENTENCE, type ChatLanguage } from "@server/listing/chat/chat.types";
import { CHAT_SENTENCES, DEVICE_SENTENCE, fill, sentenceFor, type SentenceKey } from "@/components/listing/chat/chat-sentences-copy";

const LANGUAGES = Object.values(CHAT_LANGUAGE) as ChatLanguage[];
const KEYS = Object.keys(CHAT_SENTENCES) as SentenceKey[];
const tokensOf = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

/** 360px less the gutters and the bubble's padding holds about this many characters a line at body size (C1 Long content). */
const CHARS_PER_LINE = 48;
const MAX_LINES = 3;

describe("every chat sentence is a key in all five languages (A7, D8)", () => {
  it("the stored sentence keys and the device's own sentences are all here, and nothing else", () => {
    const named = [...Object.values(CHAT_SENTENCE), ...Object.values(DEVICE_SENTENCE)].sort();
    expect([...KEYS].sort()).toEqual(named);
  });

  it.each(KEYS)("%s has English, Hindi, Gujarati, Urdu and Hinglish, none empty (A7)", (key) => {
    for (const language of LANGUAGES) expect(CHAT_SENTENCES[key][language]?.trim(), `${key} in ${language}`).toBeTruthy();
    expect(Object.keys(CHAT_SENTENCES[key]).sort()).toEqual([...LANGUAGES].sort());
  });

  it.each(KEYS)("%s fills the same fill-ins in every language, so a value is never lost in one of them", (key) => {
    const english = tokensOf(CHAT_SENTENCES[key].EN);
    for (const language of LANGUAGES) expect(tokensOf(CHAT_SENTENCES[key][language]), `${key} in ${language}`).toEqual(english);
  });

  it("a language is its own script, so a Hindi sentence is not English left in place (A7)", () => {
    const has = (re: RegExp) => (key: SentenceKey, language: ChatLanguage) => re.test(CHAT_SENTENCES[key][language].replace(/\{\w+\}|Bhendi-Bazaar\.Com|Help|Undo|Change|Channels|Pack of/g, ""));
    // "{fact}: {answer}?" holds no word of its own.
    for (const key of KEYS.filter((k) => k !== DEVICE_SENTENCE.READ_BACK)) {
      expect(has(/[\u0900-\u097F]/)(key, "HI"), `${key} HI`).toBe(true);
      expect(has(/[\u0A80-\u0AFF]/)(key, "GU"), `${key} GU`).toBe(true);
      expect(has(/[\u0600-\u06FF]/)(key, "UR"), `${key} UR`).toBe(true);
    }
  });

  it("no sentence runs past three lines at a phone's measure, in any language (C1 Long content)", () => {
    for (const key of KEYS) {
      for (const language of LANGUAGES) {
        for (const line of CHAT_SENTENCES[key][language].split("\n")) {
          expect(line.length, `${key} in ${language} is ${line.length} characters`).toBeLessThanOrEqual(CHARS_PER_LINE * MAX_LINES);
        }
      }
    }
  });
});

describe("a sentence is written in the chat's language and filled with what the product holds (A7)", () => {
  it("each language says the ready sentence in its own words, English being the signed-off one", () => {
    expect(sentenceFor(CHAT_SENTENCE.READY, CHAT_LANGUAGE.EN)).toBe("That's everything buyers on Bhendi-Bazaar.Com need. Your product is ready.");
    const said = new Set(LANGUAGES.map((language) => sentenceFor(CHAT_SENTENCE.READY, language)));
    expect(said.size).toBe(LANGUAGES.length);
  });

  it("fill-ins are replaced and a missing one is left as written, so a mistake shows", () => {
    expect(fill("Saved: {facts}.", { facts: "fabric, fit" })).toBe("Saved: fabric, fit.");
    expect(fill("{n} of {m}", { n: 2 })).toBe("2 of {m}");
    expect(sentenceFor(DEVICE_SENTENCE.SAVED, CHAT_LANGUAGE.GU, { facts: "fabric" })).toContain("fabric");
  });

  it("the signed-off English deck is word for word (ux.md copy deck)", () => {
    const en = (key: SentenceKey, params?: Record<string, string | number>) => sentenceFor(key, CHAT_LANGUAGE.EN, params);
    expect(en(DEVICE_SENTENCE.SAVED, { facts: "sleeve length, fit" })).toBe("Saved: sleeve length, fit.");
    expect(en(DEVICE_SENTENCE.UNDONE, { facts: "fit" })).toBe("Undone — fit back as they were.");
    expect(en(DEVICE_SENTENCE.GAVE_UP)).toBe("I couldn't read that just now. Tap an answer above, or try again.");
    expect(en(DEVICE_SENTENCE.NO_MATCH, { question: "Fabric" })).toBe("I couldn't match that to Fabric. Pick one of these, or say it another way.");
    expect(en(DEVICE_SENTENCE.CHANGE_FIELD, { field: "name", text: "Rayon kurta" })).toBe('Change the name to "Rayon kurta"?');
    expect(en(DEVICE_SENTENCE.CONTACT_LEFT_OUT)).toBe("I left out contact details — buyers reach you through Bhendi-Bazaar.Com.");
    expect(en(DEVICE_SENTENCE.MARKET_OPTIONAL, { marketplace: "Amazon", facts: "barcode, brand" })).toBe("Optional: Amazon also asks for barcode, brand. Answer now, or any time later.");
    expect(en(DEVICE_SENTENCE.MARKET_ON_SALE, { marketplaces: "Amazon", n: 2 })).toBe("It's on sale on Bhendi-Bazaar.Com. To sell it on Amazon too, it needs 2 more answers. It stays on sale here whatever you choose.");
    expect(en(DEVICE_SENTENCE.MARKET_SAVED_DRAFT, { marketplace: "Amazon" })).toBe("Saved. Amazon will be ticked when you put it on sale.");
    expect(en(DEVICE_SENTENCE.MARKET_SENDING, { marketplace: "Amazon" })).toBe("Saved. Sending to Amazon — any problem shows on this product.");
    expect(en(DEVICE_SENTENCE.MARKET_SEND_FAILED, { marketplace: "Amazon" })).toBe("Saved. Amazon couldn't be reached — we'll try again.");
    expect(en(DEVICE_SENTENCE.UNUSUAL, { x: "₹90,000", category: "Kurtas" })).toBe("₹90,000 is unusual for Kurtas. Type it again to be sure.");
    expect(en(DEVICE_SENTENCE.COPIED, { k: 4, name: "Rayon kurta" })).toBe("Copied 4 answers from Rayon kurta.");
  });
});
