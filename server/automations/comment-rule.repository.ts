import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";

/** The one way to reach `CommentRule` (ADR-0003). */

const RULE = {
  id: true,
  postId: true,
  keyword: true,
  messageTemplate: true,
  productIds: true,
  publicReply: true,
  publicReplyText: true,
  paused: true,
  version: true,
} as const;

export type CommentRuleRow = { id: string; postId: string | null; keyword: string; messageTemplate: string; productIds: string[]; publicReply: boolean; publicReplyText: string | null; paused: boolean; version: number };

export interface NewPostRule {
  orgId: string;
  postId: string;
  keyword: string;
  messageTemplate: string;
  productIds: readonly string[];
}

export const commentRuleRepository = {
  /** The post's own rule, paused or not: a paused one still stands in for the shop-wide rule (Q1). */
  async forPost(orgId: string, postId: string): Promise<CommentRuleRow | null> {
    return await prisma.commentRule.findFirst({ where: { orgId, postId }, select: RULE });
  },

  async shopWide(orgId: string): Promise<CommentRuleRow | null> {
    return await prisma.commentRule.findFirst({ where: { orgId, postId: null }, select: RULE });
  },

  async find(orgId: string, id: string): Promise<CommentRuleRow | null> {
    return await prisma.commentRule.findFirst({ where: { id, orgId }, select: RULE });
  },

  /**
   * The post's default rule (D2, Q12), inside schedule's transaction. A post that has a rule keeps it, as the
   * shop left it: rescheduling never rewrites the shop's words or turns a paused rule back on.
   */
  async createForPostIfAbsent(tx: Prisma.TransactionClient, rule: NewPostRule): Promise<boolean> {
    const { count } = await tx.commentRule.createMany({
      data: [{ orgId: rule.orgId, postId: rule.postId, keyword: rule.keyword, messageTemplate: rule.messageTemplate, productIds: [...rule.productIds] }],
      skipDuplicates: true,
    });
    return count === 1;
  },

  /** Pause or Resume (D5, R9): only at the version the shop saw, and only a change; the settings stay. */
  async setPausedIfVersion(orgId: string, id: string, version: number, paused: boolean): Promise<boolean> {
    const { count } = await prisma.commentRule.updateMany({
      where: { id, orgId, version, paused: !paused },
      data: { paused, version: { increment: 1 } },
    });
    return count === 1;
  },
};
