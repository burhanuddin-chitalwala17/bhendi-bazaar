import { z } from "zod";
import { COMMENT_DM_MAX, COMMENT_RULE_ERRORS, KEYWORD_PATTERN, PUBLIC_REPLY_MAX, SHOP_WIDE_PRODUCTS_MAX } from "@server/automations/automations.types";

/** Pause or Resume (comment-automations D5): only the version the shop saw; the rule's settings are not touched. */
export const commentRulePauseSchema = z.object({ version: z.number().int().min(0) }).strict();
export type CommentRulePauseInput = z.infer<typeof commentRulePauseSchema>;

/** A rule's save (R1, R2): the shop's words only; products come from the post, version null makes the rule (decisions Q21). */
export const commentRuleSaveSchema = z
  .object({
    version: z.number().int().min(0).nullable(),
    keyword: z.string().trim().regex(KEYWORD_PATTERN, COMMENT_RULE_ERRORS.keyword),
    messageTemplate: z.string().trim().min(1, COMMENT_RULE_ERRORS.messageEmpty).max(COMMENT_DM_MAX, COMMENT_RULE_ERRORS.messageLong),
    publicReply: z.boolean(),
    publicReplyText: z.string().trim().max(PUBLIC_REPLY_MAX, COMMENT_RULE_ERRORS.publicReplyLong).nullable(),
    paused: z.boolean(),
  })
  .strict();
export type CommentRuleSaveBody = z.infer<typeof commentRuleSaveSchema>;

/** The shop-wide rule's save (R2, decisions Q24): the words, and the ids of the products it names; the service checks they are the shop's. */
export const shopWideRuleSaveSchema = commentRuleSaveSchema.extend({
  productIds: z.array(z.string().min(1).max(64)).max(SHOP_WIDE_PRODUCTS_MAX),
});
