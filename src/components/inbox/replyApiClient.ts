import { apiRequest } from "@/lib/api-client";
import type { HiddenCommentDTO } from "@server/inbox/inbox-actions.types";
import type { ChatTemplateDTO } from "@server/campaigns/campaigns.types";
import type { PrivateReplyDTO, SentReplyDTO, TemplateReplyDTO, UndoneReplyDTO } from "@server/inbox/inbox-send.types";
import type { OrderLinkInput, PrivateReplyInput, ReplyInput, TemplateReplyInput } from "@/lib/validation/schemas/inbox-reply.schema";
import type { OrderCardDTO } from "@server/inbox/inbox-order.types";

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
  /** The templates this WhatsApp thread may send, with their price and filled words (inbox-whatsapp D3). */
  templates(orgId: string, conversationId: string) {
    return apiRequest<{ templates: ChatTemplateDTO[] }>(`/api/org/${orgId}/inbox/conversations/${conversationId}/actions`);
  },
  sendTemplate(orgId: string, conversationId: string, body: TemplateReplyInput) {
    return apiRequest<{ template: TemplateReplyDTO }>(`/api/org/${orgId}/inbox/conversations/${conversationId}/actions`, {
      method: "POST",
      body: { action: "send_template", ...body },
    });
  },
  retry(orgId: string, messageId: string) {
    return apiRequest<{ message: SentReplyDTO }>(`/api/org/${orgId}/inbox/messages/${messageId}/retry`, { method: "POST" });
  },
};

/** A cart's order card and its one action, Send checkout link (inbox-whatsapp D4). */
export const orderCardApiClient = {
  card(orgId: string, messageId: string, signal?: AbortSignal) {
    return apiRequest<{ card: OrderCardDTO }>(`/api/org/${orgId}/inbox/messages/${messageId}/order`, { signal });
  },
  sendLink(orgId: string, messageId: string, body: OrderLinkInput) {
    return apiRequest<{ message: SentReplyDTO }>(`/api/org/${orgId}/inbox/messages/${messageId}/order`, { method: "POST", body });
  },
};
