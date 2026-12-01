import { apiRequest } from "@/lib/api-client";
import type { CommentActivityDTO, CommentRuleDTO } from "@server/automations/automations.types";

/** A post's Comment-to-DM section (comment-automations D5): its activity, and Pause/Resume at the version shown; a 409 re-reads. */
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
};
