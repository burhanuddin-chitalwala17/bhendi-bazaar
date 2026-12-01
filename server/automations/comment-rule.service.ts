import { productService } from "@server/catalog/product.service";
import { ConflictError, NotFoundError } from "@server/shared/domain-error";
import type { AfterScheduleWrite, ScheduledPost } from "@server/social/after-schedule";
import { AUTOMATIONS_COPY } from "./automations-copy";
import { DEFAULT_KEYWORD, type CommentRuleDTO } from "./automations.types";
import { commentRuleRepository, type CommentRuleRow } from "./comment-rule.repository";

/** A post's rule: made on by default when it is scheduled (D2, Q12), paused and resumed by the shop (D5, R9). */

export function toRuleDto(row: CommentRuleRow): CommentRuleDTO {
  return { id: row.id, postId: row.postId, keyword: row.keyword, paused: row.paused, publicReply: row.publicReply, version: row.version };
}

export const commentRuleService = {
  /**
   * On by default (D2, Q12): a post buyers can comment on that names a product gets a rule, keyword SHOP, its
   * words pre-filled from the products still sold. The names are read here, outside schedule's transaction; the
   * write runs inside it, and a post that already has a rule keeps it (Q17).
   */
  async onScheduled(post: ScheduledPost): Promise<AfterScheduleWrite | null> {
    if (!post.commentable || post.productIds.length === 0) return null;
    const live = (await productService.forMessage(post.orgId, post.productIds)).filter((p) => !p.archived);
    const rule = {
      orgId: post.orgId,
      postId: post.postId,
      keyword: DEFAULT_KEYWORD,
      messageTemplate: AUTOMATIONS_COPY.defaultDm(live.map((p) => p.name)),
      productIds: post.productIds,
    };
    return async (tx) => {
      await commentRuleRepository.createForPostIfAbsent(tx, rule);
    };
  },

  /** Pause or Resume at the version the shop saw (D5): asking for what already is answers it; a stale one is 409. */
  async setPaused(orgId: string, ruleId: string, version: number, paused: boolean): Promise<CommentRuleDTO> {
    const changed = await commentRuleRepository.setPausedIfVersion(orgId, ruleId, version, paused);
    const current = await commentRuleRepository.find(orgId, ruleId);
    if (!current) throw new NotFoundError(AUTOMATIONS_COPY.ruleNotFound);
    if (changed || (current.version === version && current.paused === paused)) return toRuleDto(current);
    throw new ConflictError(AUTOMATIONS_COPY.stale);
  },
};
