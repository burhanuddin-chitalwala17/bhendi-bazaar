import { z } from "zod";

/** Pause or Resume (comment-automations D5): only the version the shop saw; the rule's settings are not touched. */
export const commentRulePauseSchema = z.object({ version: z.number().int().min(0) }).strict();
export type CommentRulePauseInput = z.infer<typeof commentRulePauseSchema>;
