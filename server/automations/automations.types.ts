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
/** Letters and digits, 2 to 20 (Q3); marks too, since a Devanagari word is letters and vowel signs. */
export const KEYWORD_PATTERN = /^[\p{L}\p{M}\p{N}]{2,20}$/u;

/** A product as the DM names it. `buyUrl` is null when no checkout link could be made for it. */
export interface DmProduct {
  name: string;
  buyUrl: string | null;
  pageUrl: string;
}
