/**
 * No contact detail reaches a listing (ai-listing-assist trd D5, programme Q35, H6). Every example
 * the spec and Q35 name, in each script a shop's notes may use, and the near misses a listing
 * legitimately holds — sizes, a barcode, dimensions — which must survive.
 */
import { describe, expect, it } from "vitest";
import { stripContacts } from "@server/content/writing/contact-stripper";

const REMOVED: Array<[string, string, string]> = [
  ["an ASCII mobile (spec A9)", "Call 9876543210 for more.", "Call for more."],
  ["a mobile with country code and separators", "Call +91 98765-43210.", "Call."],
  ["a landline in brackets", "Shop (022) 2345 6789 open daily", "Shop open daily"],
  ["Devanagari digits (spec A9)", "फोन ९८७६५४३२१० करें", "फोन करें"],
  ["Gujarati digits", "નંબર ૯૮૭૬૫૪૩૨૧૦", "નંબર"],
  ["Arabic-Indic digits", "رابطہ ٩٨٧٦٥٤٣٢١٠", "رابطہ"],
  ["Eastern Arabic-Indic digits", "رابطہ ۹۸۷۶۵۴۳۲۱۰", "رابطہ"],
  ["mixed scripts", "Call 98७६5४3210 today", "Call today"],
  ["English digit words", "Ring nine eight seven six five four three two one zero now", "Ring now"],
  ["Hindi digit words", "नौ आठ सात छह पांच चार तीन दो एक पर", "पर"],
  ["romanised Hindi digit words", "nau aath saat chhe paanch char teen do ek", ""],
  ["an email", "Mail a.b@gmail.com today", "Mail today"],
  ["a UPI id", "Pay shop@ybl", "Pay"],
  ["a UPI id on an ok… handle", "Pay shop.name@okaxis now", "Pay now"],
  ["a Paytm UPI id", "Pay 98765@paytm", "Pay"],
  ["an @handle", "Follow @kurta_house for more", "Follow for more"],
  ["a social name and handle", "Insta: kurta.house", ""],
  ["IG with a dash", "IG - kurtahouse", ""],
  ["WhatsApp with a number", "WhatsApp 98765 43210", "WhatsApp"],
  ["a wa.me link", "Chat wa.me/919876543210", "Chat"],
  ["two numbers run together (review, 2026-12-15)", "Call 98765 43210 98765 43211 now", "Call now"],
  ["a number in pairs", "Call 98-76-54-32-10", "Call"],
  ["a number in threes", "Call 987 654 321 0", "Call"],
  ["a social name and a handle with no colon", "follow instagram bhendi_shop", "follow"],
  ["a URL", "See https://example.test/kurta", "See"],
  ["a www address", "Visit www.kurtahouse.com", "Visit"],
  ["a bare domain", "Order at kurtahouse.in", "Order at"],
];

const KEPT = [
  "Sizes 36 38 40 42.",
  "Barcode 89012345678901",
  "Length 120 x 200 cm",
  "Cotton kurta with hand embroidery on the neck.",
  "Instagram ready look",
  "One size fits all.",
  "Pack of 2, 100 ml each.",
];

describe("the contact stripper (spec A9)", () => {
  it.each(REMOVED)("removes %s", (_, input, expected) => {
    expect(stripContacts(input)).toEqual({ text: expected, stripped: true });
  });

  it.each(KEPT)("keeps %s, and says nothing was removed", (input) => {
    expect(stripContacts(input)).toEqual({ text: input, stripped: false });
  });
});
