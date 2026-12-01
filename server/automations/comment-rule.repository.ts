import { prisma } from "@server/shared/prisma";

/** The one way to reach `CommentRule` (ADR-0003). */

const RULE = {
  id: true,
  keyword: true,
  messageTemplate: true,
  productIds: true,
  publicReply: true,
  publicReplyText: true,
  paused: true,
} as const;

export type CommentRuleRow = { id: string; keyword: string; messageTemplate: string; productIds: string[]; publicReply: boolean; publicReplyText: string | null; paused: boolean };

export const commentRuleRepository = {
  /** The post's own rule, paused or not: a paused one still stands in for the shop-wide rule (Q1). */
  async forPost(orgId: string, postId: string): Promise<CommentRuleRow | null> {
    return await prisma.commentRule.findFirst({ where: { orgId, postId }, select: RULE });
  },

  async shopWide(orgId: string): Promise<CommentRuleRow | null> {
    return await prisma.commentRule.findFirst({ where: { orgId, postId: null }, select: RULE });
  },
};
