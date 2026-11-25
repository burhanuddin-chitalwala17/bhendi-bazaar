import { afterEach, describe, expect, it } from "vitest";

import { FIRST_OFFER_ANSWER, firstOfferPayload, parseFirstOfferPayload } from "@server/audience/first-offer";
import { bsuidHash, phoneHash } from "@server/audience/phone-hash";

describe("first-offer button payloads (consent-core D5)", () => {
  it("round-trips each answer with the contact it was sent to", () => {
    expect(firstOfferPayload(FIRST_OFFER_ANSWER.YES, "c1")).toBe("FO_YES:c1");
    expect(firstOfferPayload(FIRST_OFFER_ANSWER.STOP, "c1")).toBe("FO_STOP:c1");
    expect(parseFirstOfferPayload("FO_YES:c1")).toEqual({ answer: FIRST_OFFER_ANSWER.YES, contactId: "c1" });
    expect(parseFirstOfferPayload("FO_STOP:c1")).toEqual({ answer: FIRST_OFFER_ANSWER.STOP, contactId: "c1" });
  });

  it("reads anything else as no answer: a typed message is a chat, not a button", () => {
    for (const text of ["FO_YES:", "FO_MAYBE:c1", "fo_yes:c1", "YES", " FO_YES:c1", "FO_YES:c1 extra"]) {
      expect(parseFirstOfferPayload(text), text).toBeNull();
    }
  });
});

describe("the stop marker's phone hash (consent-core D6)", () => {
  const original = process.env.CONTACT_HASH_KEY;
  afterEach(() => {
    process.env.CONTACT_HASH_KEY = original;
  });

  it("is the same for the same number and names nobody without the key", () => {
    const a = phoneHash("+919812345678");
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(phoneHash("+919812345678")).toBe(a);
    expect(phoneHash("+919812345679")).not.toBe(a);
    expect(bsuidHash("919812345678")).not.toBe(phoneHash("+919812345678"));
    process.env.CONTACT_HASH_KEY = "1".repeat(64);
    expect(phoneHash("+919812345678")).not.toBe(a);
  });

  it("refuses to hash without a well-formed key, or a number not in E.164", () => {
    process.env.CONTACT_HASH_KEY = "";
    expect(() => phoneHash("+919812345678")).toThrow(/CONTACT_HASH_KEY/);
    process.env.CONTACT_HASH_KEY = "short";
    expect(() => phoneHash("+919812345678")).toThrow(/CONTACT_HASH_KEY/);
    process.env.CONTACT_HASH_KEY = original;
    expect(() => phoneHash("09812345678")).toThrow(/E\.164/);
  });
});
