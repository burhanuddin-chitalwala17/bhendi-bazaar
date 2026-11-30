import { apiRequest } from "@/lib/api-client";
import type { HiddenCommentDTO } from "@server/inbox/inbox-actions.types";
import type { PrivateReplyDTO, SentReplyDTO, UndoneReplyDTO } from "@server/inbox/inbox-send.types";
import type { PrivateReplyInput, ReplyInput } from "@/lib/validation/schemas/inbox-reply.schema";

/** The reply box's calls (inbox-core D6): send holds 7 s, Undo takes it back, Try again re-queues a failed one. */
export const replyApiClient = {
  send(orgId: string, conversationId: string, body: ReplyInput) {
    return apiRequest<{ message: SentReplyDTO }>(`/api/org/${orgId}/inbox/conversations/${conversationId}/messages`, { method: "POST", body });
  },
  undo(orgId: string, messageId: string) {
    return apiRequest<{ reply: UndoneReplyDTO }>(`/api/org/${orgId}/inbox/messages/${messageId}/undo`, { method: "POST" });
  },
  /** A comment answered by one DM (inbox-instagram D3): answers the DM it went into. */
  privateReply(orgId: string, conversationId: string, body: PrivateReplyInput) {
    return apiRequest<{ reply: PrivateReplyDTO }>(`/api/org/${orgId}/inbox/conversations/${conversationId}/actions`, {
      method: "POST",
      body: { action: "private_reply", ...body },
    });
  },
  /** Hide or Unhide on Instagram (inbox-instagram D4). */
  setCommentHidden(orgId: string, conversationId: string, messageId: string, hidden: boolean) {
    return apiRequest<{ comment: HiddenCommentDTO }>(`/api/org/${orgId}/inbox/conversations/${conversationId}/actions`, {
      method: "POST",
      body: { action: hidden ? "hide_comment" : "unhide_comment", messageId },
    });
  },
  retry(orgId: string, messageId: string) {
    return apiRequest<{ message: SentReplyDTO }>(`/api/org/${orgId}/inbox/messages/${messageId}/retry`, { method: "POST" });
  },
};
