import { CONTACT_LANGUAGE, type ContactLanguage } from "./consent.types";

/** What a buyer's chat message asks of a shop's consent (consent-core D3, Q5, Q9). */
export const KEYWORD = {
  OPT_IN: "OPT_IN",
  STOP: "STOP",
  HINDI: "HINDI",
  ENGLISH: "ENGLISH",
} as const;
export type Keyword = (typeof KEYWORD)[keyof typeof KEYWORD];

// "हां" is how most keyboards type हाँ (decisions Q17).
const WORDS: Record<string, Keyword> = {
  yes: KEYWORD.OPT_IN,
  haan: KEYWORD.OPT_IN,
  "हाँ": KEYWORD.OPT_IN,
  "हां": KEYWORD.OPT_IN,
  start: KEYWORD.OPT_IN,
  stop: KEYWORD.STOP,
  unsubscribe: KEYWORD.STOP,
  "बंद": KEYWORD.STOP,
  "रोको": KEYWORD.STOP,
  hindi: KEYWORD.HINDI,
  english: KEYWORD.ENGLISH,
};

const fold = (text: string) => text.normalize("NFC").trim().toLowerCase();

/**
 * The keyword a message is, or null. The whole message must be the word, optionally followed by the
 * shop's code (the store button pre-fills "YES <code>", audience Q10), so "don't stop sending" is a chat.
 */
export function readKeyword(text: string | null, shopCode: string | null): Keyword | null {
  if (!text) return null;
  const words = fold(text).split(/\s+/);
  if (words.length > 2) return null;
  if (words.length === 2 && (!shopCode || words[1] !== fold(shopCode))) return null;
  return WORDS[words[0]] ?? null;
}

/** Whether a keyword message carries the shop's code, as only the store button's pre-filled text does (audience Q10). */
export function carriesShopCode(text: string | null, shopCode: string | null): boolean {
  if (!text || !shopCode) return false;
  const words = fold(text).split(/\s+/);
  return words.length === 2 && words[1] === fold(shopCode);
}

/** A stranger who writes the keyword in Devanagari gets their reply in Hindi (Q18). */
export const languageOfText = (text: string | null): ContactLanguage => (text && /[\u0900-\u097F]/.test(text) ? CONTACT_LANGUAGE.HI : CONTACT_LANGUAGE.EN);

/** The language a HINDI or ENGLISH keyword switches to. */
export const LANGUAGE_OF: Partial<Record<Keyword, ContactLanguage>> = {
  [KEYWORD.HINDI]: CONTACT_LANGUAGE.HI,
  [KEYWORD.ENGLISH]: CONTACT_LANGUAGE.EN,
};

/** The confirming replies, word for word from ux.md's copy deck. */
export const CONSENT_REPLY_COPY: Record<ContactLanguage, { optedIn: (shop: string) => string; stopped: (shop: string) => string; language: (shop: string) => string }> = {
  [CONTACT_LANGUAGE.EN]: {
    optedIn: (shop) => `You'll now get offers from ${shop}. Reply STOP any time to stop.`,
    stopped: (shop) => `You won't get offers from ${shop}. Reply START to get them again.`,
    language: (shop) => `Messages from ${shop} will now be in English.`,
  },
  [CONTACT_LANGUAGE.HI]: {
    optedIn: (shop) => `अब आपको ${shop} से ऑफ़र मिलेंगे। रोकने के लिए कभी भी STOP भेजें।`,
    stopped: (shop) => `अब आपको ${shop} से ऑफ़र नहीं मिलेंगे। फिर से पाने के लिए START भेजें।`,
    language: (shop) => `अब से ${shop} के संदेश हिंदी में आएँगे।`,
  },
};
