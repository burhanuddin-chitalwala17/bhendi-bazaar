/** Automations' words: comment-to-DM (comment-automations ux.md, Q4) and automatic replies (enquiry-autoreplies ux.md). */
export const AUTOMATIONS_COPY = {
  /** The public reply under the comment, unless the shop rewrote it (Q4). */
  publicReply: "Sent you a DM 📩",
  buyNow: "Buy now",
  seeDetails: "See details",
  /** The pre-filled greeting (enquiry-autoreplies Q1); `{name}` and `{shop}` are filled at send. */
  greetingEn: "Hi {name}! Welcome to {shop} 🌙 How can we help?",
  greetingHi: "नमस्ते {name}! {shop} में आपका स्वागत है 🌙 हम आपकी कैसे मदद करें?",
  /** The words a post's rule starts with (ux.md copy deck); each product's lines follow at send (Q4). */
  defaultDm: (names: readonly string[]): string =>
    names.length === 1 ? `Here's the ${names[0]} you asked about 👇` : "Here's what you asked about 👇",
  /** The shop-wide rule's first words (decisions Q22): it names no products, so its link is the shop's. */
  shopWideDm: (storeUrl: string | null): string => (storeUrl ? `Here's our shop 👇 ${storeUrl}` : "Here's what you asked about 👇"),
  ruleNotFound: "This post has no comment-to-DM.",
  /** A picked id that is not one of the shop's products (decisions Q24). */
  productNotYours: "Pick from your shop's own products.",
  stale: "This was changed elsewhere. Here it is as it is now.",
  /** `{name}` when the platform gave none, `{shop}` when the shop has no profile yet. */
  nameFallback: "there",
  shopFallback: "our shop",
  /** Outside shop hours (Q2); `{time}` is when it opens next. */
  away: "We're closed now and reply from {time}.",
  handover: "Thanks! Someone from the shop will reply as soon as they can.",
  handoverFrom: "Thanks! Someone from the shop will reply from {time}.",
  /** When the shop opens next, if not today. */
  tomorrow: "{time} tomorrow",
  onDay: "{time} on {day}",
  am: "am",
  pm: "pm",
  daysShort: { MON: "Mon", TUE: "Tue", WED: "Wed", THU: "Thu", FRI: "Fri", SAT: "Sat", SUN: "Sun" },
  days: { MON: "Monday", TUE: "Tuesday", WED: "Wednesday", THU: "Thursday", FRI: "Friday", SAT: "Saturday", SUN: "Sunday" },
  /** Answers drawn from the shop's own settings (D4, Q3); a question with none is never offered. */
  answerReturns: "Returns: {promise}.",
  answerReturnsNote: "Returns: {promise}. {note}",
  answerWhere: "You'll find us at {location}.",
  answerHowToOrder: "Pick what you like on our shop and order there: {url}",
  /** Button labels under the greeting and on Instagram's profile (D7, ux.md copy deck); WhatsApp's cap is 20 characters. */
  questions: { COD: "Cash on delivery", RETURNS: "Returns", DELIVERY: "Delivery", WHERE: "Where we are", HOW_TO_ORDER: "How to order" },
  talkToShop: "Talk to the shop",
  /** A product's card (product-answers ux.md copy deck); links follow it, one a line. */
  productPriceWas: "{price} (was {list})",
  productInStockSizes: "In stock: {sizes}",
  productInStock: "In stock",
  productOutOfStock: "Out of stock right now",
  productAuction: "This piece is in an auction right now and not for sale.",
  seeAuction: "See auction",
  /** Which-one (D4) and the back-in-stock request (D5); the button fits the 20-character cap (Q7). */
  whichOne: "Which one do you mean?",
  tellMeWhenBack: "Notify me when back",
  backInStockKept: "We'll message you when it's back.",
} as const;
