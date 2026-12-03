import { autoReplyService } from "@server/automations/auto-reply.service";
import type { AutoRepliesTabDTO, ProductQuestionsStripDTO } from "@server/automations/auto-replies.types";
import { productAnswers } from "@server/automations/product-answer.service";
import { inboxRead } from "@server/inbox/inbox-read.service";
import type { ConversationRowDTO } from "@server/inbox/inbox-view.types";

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

  /** The Inbox's daily strip; a failed read hides it rather than cost the Inbox. */
  async productStrip(orgId: string): Promise<ProductQuestionsStripDTO | null> {
    try {
      return await autoReplyService.productStrip(orgId);
    } catch (error) {
      console.error("[Inbox] product strip read failed:", error instanceof Error ? error.name : error);
      return null;
    }
  },

  /** The chats behind the strip's "need you" (product-answers R7); null when the read failed. */
  async productQuestionsNeedingYou(orgId: string): Promise<ConversationRowDTO[] | null> {
    try {
      const strip = await autoReplyService.productStrip(orgId);
      if (!strip) return [];
      return await inboxRead.rows(orgId, await productAnswers.needingYou(orgId, strip.day));
    } catch (error) {
      console.error("[Inbox] product questions read failed:", error instanceof Error ? error.name : error);
      return null;
    }
  },
};
