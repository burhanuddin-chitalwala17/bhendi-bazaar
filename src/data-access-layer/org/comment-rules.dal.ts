import { commentActivityRead } from "@server/automations/comment-activity.read";
import { commentRuleService } from "@server/automations/comment-rule.service";
import type { CommentActivityDTO, CommentRuleDTO, ShopWideRuleDTO } from "@server/automations/automations.types";

/** Comment-to-DM for the composer, the post detail and Auto-replies (comment-automations unit 3). A failed read costs the section, not the page. */
export const commentRulesDAL = {
  forPost: (orgId: string, postId: string): Promise<CommentRuleDTO | null> => quiet(commentRuleService.forPost(orgId, postId)),
  activity: (orgId: string, postId: string): Promise<CommentActivityDTO | null> => quiet(commentActivityRead.forPost(orgId, postId)),
  shopWide: (orgId: string): Promise<ShopWideRuleDTO | null> => quiet(commentRuleService.shopWide(orgId)),
};

async function quiet<T>(read: Promise<T | null>): Promise<T | null> {
  try {
    return await read;
  } catch (error) {
    console.error("[Comment-to-DM] read failed:", error instanceof Error ? error.name : error);
    return null;
  }
}
