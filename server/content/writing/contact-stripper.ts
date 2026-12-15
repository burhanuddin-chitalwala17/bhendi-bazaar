/**
 * Takes contact details out of a model's words before anything reads them (ai-listing-assist trd D5,
 * programme Q35): a listing that carries a phone number moves the sale off the platform. Pure, and
 * deliberately greedy — a stray removed word costs less than a number that reaches a buyer.
 */

/** ASCII, Devanagari, Gujarati and both Arabic-Indic digit sets, which a shop's notes may mix. */
const DIGIT = "[0-9०-९૦-૯٠-٩۰-۹]";
const PHONE = new RegExp(`\\+?\\(?${DIGIT}(?:[\\s\\-.()]{0,3}${DIGIT}){7,}`, "g");

const URL = /\b(?:https?:\/\/|www\.)\S+/gi;
const BARE_DOMAIN = /\b[\w-]+(?:\.[\w-]+)*\.(?:com|in|net|org|co|shop|store|me|io|app|link|ly|biz|info)\b(?:\/\S*)?/gi;
/** Emails and UPI ids alike: `name@bank` needs no dot to be a payment address. */
const AT_ADDRESS = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*/g;
const SOCIAL = /\b(?:insta(?:gram)?|ig|fb|facebook|whats\s?app|wa|telegram|youtube|yt|twitter|snapchat)\b\s*(?::|-|@|\bid\b|\bhandle\b)\s*@?[\w.]+/gi;
const HANDLE = /(^|[^\w])@[\w.]{2,}/g;

/** Digit words in English, Hindi and romanised Hindi; seven running together is a number read out. */
const DIGIT_WORD =
  "(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|double|triple|" +
  "शून्य|एक|दो|तीन|चार|पांच|पाँच|छह|छः|सात|आठ|नौ|" +
  "shunya|ek|do|teen|char|chaar|paanch|panch|chhe|chhah|saat|aath|nau)";
const SPELLED = new RegExp(`(?<![\\p{L}])${DIGIT_WORD}(?:[\\s,\\-]+${DIGIT_WORD}){6,}(?![\\p{L}])`, "giu");

const digitsIn = (text: string) => text.match(new RegExp(DIGIT, "g")) ?? [];

/**
 * A run of 8–13 digits with at least one group of four is a phone number; "32 34 36 38" (sizes)
 * and a 14-digit barcode are not.
 */
function isPhone(match: string): boolean {
  const count = digitsIn(match).length;
  if (count < 8 || count > 13) return false;
  return match.split(/[\s\-.()+]+/).some((group) => digitsIn(group).length >= 4);
}

export interface Stripped {
  text: string;
  /** Whether anything was removed: the form says so (W3, Q25). */
  stripped: boolean;
}

export function stripContacts(input: string): Stripped {
  let removed = false;
  const drop = (text: string, pattern: RegExp, keep: (match: string) => boolean = () => false) =>
    text.replace(pattern, (match, lead?: unknown) => {
      if (keep(match)) return match;
      removed = true;
      return typeof lead === "string" && pattern === HANDLE ? lead : " ";
    });

  let text = input;
  text = drop(text, URL);
  text = drop(text, AT_ADDRESS);
  text = drop(text, SOCIAL);
  text = drop(text, HANDLE);
  text = drop(text, BARE_DOMAIN);
  text = drop(text, PHONE, (match) => !isPhone(match));
  text = drop(text, SPELLED);
  if (!removed) return { text: input, stripped: false };
  const tidy = text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +([,.;:!?])/g, "$1")
    .replace(/^ +| +$/gm, "")
    .trim();
  return { text: tidy, stripped: true };
}
