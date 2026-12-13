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

describe("the first offer's run (audience D5, Q33)", () => {
  it("names the starter campaigns submits, whose quick replies are Yes then Stop, as the payloads are", async () => {
    const { FIRST_OFFER_TEMPLATE, STARTER_KEY } = await import("@server/campaigns/campaigns.types");
    const { starterTemplates } = await import("@server/campaigns/templates");
    const { firstOfferQuickReplies } = await import("@server/audience/first-offer");
    const starter = starterTemplates().find((t) => t.key === STARTER_KEY.FIRST_OFFER)!;
    expect(starter.name).toBe(FIRST_OFFER_TEMPLATE);
    expect(starter.content.buttons.map((b) => b.kind)).toEqual(["QUICK_REPLY", "QUICK_REPLY"]);
    expect(firstOfferQuickReplies("c1")).toEqual(["FO_YES:c1", "FO_STOP:c1"]);
  });

  it("keeps the pace the migration's CHECK pins (sentToday <= 100)", async () => {
    const { FIRST_OFFER_PER_DAY } = await import("@server/audience/first-offer.types");
    expect(FIRST_OFFER_PER_DAY).toBe(100);
  });

  it("counts days in IST and picks up the next IST morning", async () => {
    const { doneByDay, istDay, nextIstMorning } = await import("@server/audience/first-offer");
    expect(istDay(new Date("2026-12-03T19:00:00Z"))).toBe("2026-12-04");
    expect(nextIstMorning(new Date("2026-12-03T19:00:00Z")).toISOString()).toBe("2026-12-05T04:30:00.000Z");
    expect(doneByDay(new Date("2026-12-03T05:00:00Z"), 312, 100)).toBe("2026-12-06");
    expect(doneByDay(new Date("2026-12-03T05:00:00Z"), 100, 100)).toBe("2026-12-03");
    expect(doneByDay(new Date("2026-12-03T05:00:00Z"), 0, 100)).toBeNull();
  });
});
