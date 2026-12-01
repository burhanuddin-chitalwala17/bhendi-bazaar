import { autoReplyService } from "@server/automations/auto-reply.service";
import type { AutoRepliesTabDTO } from "@server/automations/auto-replies.types";

/** The Inbox settings' Auto-replies tab (enquiry-autoreplies unit 3). */
export const autoRepliesDAL = {
  /** Null when the read failed, so the page still draws with its error state. */
  async tab(orgId: string): Promise<AutoRepliesTabDTO | null> {
    try {
      return await autoReplyService.tab(orgId);
    } catch (error) {
      console.error("[Inbox] auto-replies read failed:", error instanceof Error ? error.name : error);
      return null;
    }
  },
};
