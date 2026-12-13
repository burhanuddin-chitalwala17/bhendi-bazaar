import { conversationSources } from "@server/channels/conversation-source.service";
import { CONVERSATION_ACTION, SOCIAL_ERROR } from "@server/channels/conversation-source.types";
import { ConflictError, NotFoundError } from "@server/shared/domain-error";
import { prisma } from "@server/shared/prisma";
import { conversationReplies, conversationRepository } from "./conversation.repository";
import { INBOX_ACTION_COPY, type HiddenCommentDTO } from "./inbox-actions.types";
import { CONVERSATION_KIND, MESSAGE_DIRECTION } from "./inbox.types";
import { messageRepository } from "./message.repository";

/**
 * Hiding a comment on the platform from its thread (inbox-instagram D4; R5, A5). The platform is asked
 * first; the row says hidden only once it answered done, so the thread never shows what Instagram did not.
 */
export const inboxActions = {
  async setCommentHidden(orgId: string, conversationId: string, messageId: string, hidden: boolean): Promise<HiddenCommentDTO> {
    const target = await conversationReplies.target(orgId, conversationId);
    if (!target) throw new NotFoundError(INBOX_ACTION_COPY.commentNotFound);
    const action = hidden ? CONVERSATION_ACTION.HIDE_COMMENT : CONVERSATION_ACTION.UNHIDE_COMMENT;
    if (target.kind !== CONVERSATION_KIND.COMMENT || !conversationSources.actions(target.platform, CONVERSATION_KIND.COMMENT).includes(action)) {
      throw new ConflictError(INBOX_ACTION_COPY.notOffered);
    }
    // Only a person's comment: the shop's own replies are deleted in the app, not hidden.
    const comment = await messageRepository.inThread(orgId, conversationId, { id: messageId });
    if (!comment || comment.direction !== MESSAGE_DIRECTION.IN || !comment.platformMessageId) {
      throw new NotFoundError(INBOX_ACTION_COPY.commentNotFound);
    }

    const result = await conversationSources.setCommentHidden(orgId, target.platform, target.connectionId, comment.platformMessageId, hidden);
    if (result.outcome === "failed") {
      throw new ConflictError(result.error === SOCIAL_ERROR.AUTH ? INBOX_ACTION_COPY.disconnected : INBOX_ACTION_COPY.hideFailed);
    }
    await prisma.$transaction(async (tx) => {
      await conversationRepository.lockFeed(tx, orgId);
      const moved = await messageRepository.setHidden(tx, orgId, comment.id, hidden);
      if (moved) await conversationRepository.touched(tx, [moved]);
    });
    return { id: comment.id, hidden };
  },
};
