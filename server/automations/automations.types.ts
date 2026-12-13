import { POST_PRODUCTS_MAX } from "@server/social/post.types";

/** Comment-to-DM (social-selling/comment-automations): the closed sets, limits and words. */

/** What became of a comment a rule matched (D1; Q11). Pinned by a CHECK in the migration. */
export const COMMENT_MATCH_OUTCOME = {
  SENT: "SENT",
  FAILED: "FAILED",
  TOO_LATE: "TOO_LATE",
  REPEAT: "REPEAT",
  NOTHING_TO_SEND: "NOTHING_TO_SEND",
} as const;
export type CommentMatchOutcome = (typeof COMMENT_MATCH_OUTCOME)[keyof typeof COMMENT_MATCH_OUTCOME];

/** Why a match failed, when the reason is ours rather than the platform's (`SOCIAL_ERROR`). */
export const COMMENT_MATCH_REASON = {
  /** The inbox had no source for the platform, or it takes no private replies. */
  NOT_READY: "not_ready",
  /** The comment's one private reply was already used, from the inbox by a member. */
  ALREADY_ANSWERED: "already_answered",
  /** Every product the DM named is no longer sold (R8). */
  PRODUCTS_GONE: "products_gone",
} as const;

/** The keyword a post's rule starts with (Q12). */
export const DEFAULT_KEYWORD = "SHOP";
/** Instagram's text cap (Q4). */
export const COMMENT_DM_MAX = 1_000;
export const PUBLIC_REPLY_MAX = 300;
/** How many products the shop-wide rule may name: as many as a post, whose picker it uses (decisions Q24). */
export const SHOP_WIDE_PRODUCTS_MAX = POST_PRODUCTS_MAX;
/** A refused save's words, beside its field (ux "Refused"). */
export const COMMENT_RULE_ERRORS = {
  keyword: "One word, like SHOP or PRICE.",
  messageEmpty: "Write the message they'll get.",
  messageLong: `Up to ${COMMENT_DM_MAX.toLocaleString("en-IN")} characters.`,
  publicReplyLong: `Up to ${PUBLIC_REPLY_MAX} characters.`,
} as const;
/** Letters and digits, 2 to 20 (Q3); marks too, since a Devanagari word is letters and vowel signs. */
export const KEYWORD_PATTERN = /^[\p{L}\p{M}\p{N}]{2,20}$/u;

/** A product as the DM names it. `buyUrl` is null when no checkout link could be made for it. */
export interface DmProduct {
  name: string;
  buyUrl: string | null;
  pageUrl: string;
}

/** How many of a rule's newest matches its activity carries (D5); the screen shows fewer and "See all". */
export const ACTIVITY_PAGE = 50;

/** A rule as the panel, its activity and Pause/Resume answer it (R1, D5, R9). */
export interface CommentRuleDTO {
  id: string;
  postId: string | null;
  keyword: string;
  /** The shop's own words; each live product's lines follow them at send (Q4). */
  messageTemplate: string;
  paused: boolean;
  publicReply: boolean;
  /** Null is "Sent you a DM 📩" (Q14). */
  publicReplyText: string | null;
  version: number;
}

/** The shop-wide rule's section in Auto-replies (R2): the rule, or null with the words it would start with (decisions Q22). */
export interface ShopWideRuleDTO {
  rule: CommentRuleDTO | null;
  suggested: string;
  /** The products it names that are still sold, in the shop's order (decisions Q24); none sends its words only. */
  products: Array<{ id: string; name: string }>;
}

/** One match in a post's activity (Q11): its outcome, and the comment and DM as the inbox has them (Q16). */
export interface CommentMatchDTO {
  id: string;
  outcome: CommentMatchOutcome;
  reason: string | null;
  at: string;
  personName: string | null;
  personHandle: string | null;
  comment: string | null;
  conversationId: string | null;
  /** The DM's own state in the inbox (`MESSAGE_STATE`); null while it is not queued, or for no DM. */
  dmState: string | null;
}

/** A post's Comment-to-DM section (D5, Q11; ux "Post activity"). */
export interface CommentActivityDTO {
  rule: CommentRuleDTO;
  sentToday: number;
  sentTotal: number;
  /** DMs matched but not yet taken by the platform: a burst waiting out the rate limit (ux "Rate limited"). */
  answering: number;
  matches: CommentMatchDTO[];
}

/** A save from the composer panel, the post's section or the shop-wide section (R1, R2); null version is the first save. */
export interface CommentRuleSaveInput {
  version: number | null;
  keyword: string;
  messageTemplate: string;
  publicReply: boolean;
  publicReplyText: string | null;
  paused: boolean;
}

/** The shop-wide section's save: the words, and the products the shop picked, checked against its own (decisions Q24). */
export interface ShopWideRuleSaveInput extends CommentRuleSaveInput {
  productIds: string[];
}
