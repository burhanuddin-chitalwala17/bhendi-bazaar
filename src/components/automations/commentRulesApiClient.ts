import { apiRequest } from "@/lib/api-client";
import type { CommentActivityDTO, CommentRuleDTO, CommentRuleSaveInput, ShopWideRuleSaveInput } from "@server/automations/automations.types";

/** Comment-to-DM (comment-automations R1, R2, D5): a post's activity, saves, and Pause/Resume at the version shown; a 409 re-reads. */
export const commentRulesApiClient = {
  activity(orgId: string, postId: string) {
    return apiRequest<{ activity: CommentActivityDTO | null }>(`/api/org/${orgId}/posts/${postId}/comment-activity`);
  },
  pause(orgId: string, ruleId: string, version: number) {
    return apiRequest<{ rule: CommentRuleDTO }>(`/api/org/${orgId}/comment-rules/${ruleId}/pause`, { method: "POST", body: { version } });
  },
  resume(orgId: string, ruleId: string, version: number) {
    return apiRequest<{ rule: CommentRuleDTO }>(`/api/org/${orgId}/comment-rules/${ruleId}/resume`, { method: "POST", body: { version } });
  },
  savePost(orgId: string, postId: string, input: CommentRuleSaveInput) {
    return apiRequest<{ rule: CommentRuleDTO }>(`/api/org/${orgId}/posts/${postId}/comment-rule`, { method: "PUT", body: input });
  },
  saveShopWide(orgId: string, input: ShopWideRuleSaveInput) {
    return apiRequest<{ rule: CommentRuleDTO }>(`/api/org/${orgId}/comment-rules/shop-wide`, { method: "PUT", body: input });
  },
};
