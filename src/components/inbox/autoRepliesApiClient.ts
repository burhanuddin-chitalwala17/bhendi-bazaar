import { apiRequest } from "@/lib/api-client";
import type { AutoRepliesTabDTO, AutoReplySettingsChange, AutoReplyTimingChange, AutoReplyTry, AutoReplyTryDTO } from "@server/automations/auto-replies.types";

/** The Auto-replies tab's calls (enquiry-autoreplies D1, D8). */
export const autoRepliesApiClient = {
  read(orgId: string) {
    return apiRequest<{ tab: AutoRepliesTabDTO }>(`/api/org/${orgId}/inbox/auto-replies`);
  },
  save(orgId: string, body: AutoReplySettingsChange) {
    return apiRequest<{ tab: AutoRepliesTabDTO }>(`/api/org/${orgId}/inbox/auto-replies`, { method: "PATCH", body });
  },
  timing(orgId: string, body: AutoReplyTimingChange) {
    return apiRequest<{ tab: AutoRepliesTabDTO }>(`/api/org/${orgId}/inbox/auto-replies/timing`, { method: "PATCH", body });
  },
  tryIt(orgId: string, body: AutoReplyTry) {
    return apiRequest<AutoReplyTryDTO>(`/api/org/${orgId}/inbox/auto-replies/try`, { method: "POST", body });
  },
};
