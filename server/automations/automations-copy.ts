/** Automations' words: comment-to-DM (comment-automations ux.md, Q4) and automatic replies (enquiry-autoreplies ux.md). */
export const AUTOMATIONS_COPY = {
  /** The public reply under the comment, unless the shop rewrote it (Q4). */
  publicReply: "Sent you a DM 📩",
  buyNow: "Buy now",
  seeDetails: "See details",
  /** The pre-filled greeting (enquiry-autoreplies Q1); `{name}` and `{shop}` are filled at send. */
  greetingEn: "Hi {name}! Welcome to {shop} 🌙 How can we help?",
  greetingHi: "नमस्ते {name}! {shop} में आपका स्वागत है 🌙 हम आपकी कैसे मदद करें?",
} as const;
