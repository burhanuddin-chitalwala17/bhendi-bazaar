import { randomUUID } from "node:crypto";
import { audienceService } from "@server/audience/audience.service";
import { MESSAGE_CATEGORY, SEND_OUTCOME, SEND_PURPOSE, SKIP_REASON, type ChatTemplateDTO } from "@server/campaigns/campaigns.types";
import { messagingSettingsService } from "@server/campaigns/messaging-settings.service";
import { whatsAppSendService } from "@server/campaigns/whatsapp-send.service";
import { whatsAppTemplateService } from "@server/campaigns/whatsapp-template.service";
import { adminOrgService } from "@server/catalog/org.service";
import { conversationSources } from "@server/channels/conversation-source.service";
import { CONVERSATION_ACTION } from "@server/channels/conversation-source.types";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { prisma } from "@server/shared/prisma";
import { seal } from "@server/shared/seal/seal";
import type { TemplateReplyInput } from "@/lib/validation/schemas/inbox-reply.schema";
import { conversationReplies, conversationRepository, type ReplyTarget } from "./conversation.repository";
import { INBOX_SEND_COPY, type TemplateReplyDTO } from "./inbox-send.types";
import { CONVERSATION_KIND, INBOX_MESSAGE_KIND, MESSAGE_AUTHOR, MESSAGE_DIRECTION, MESSAGE_STATE, type MessageState } from "./inbox.types";
import { messageRepository, outboxRepository, type SendRow } from "./message.repository";

/**
 * A template from a WhatsApp thread (social-selling inbox-whatsapp D3, Q13): it leaves through campaigns' one
 * door, never the source, and the thread keeps a row its statuses find by `templateSendId`.
 */

/** A template refused before campaigns was asked: the shop holds no contact for this buyer (Q13). */
const NO_CONTACT = SKIP_REASON.NOT_OPTED_IN;

/** Who a WhatsApp chat is with, as audience keys a contact: the scoped id, or the E.164 key and the number given. */
function chatPerson(target: Pick<ReplyTarget, "personKey" | "personPhone">): { bsuid: string | null; phoneE164: string | null } {
  const byNumber = target.personKey.startsWith("+");
  return { bsuid: byNumber ? null : target.personKey, phoneE164: byNumber ? target.personKey : target.personPhone };
}

/** The templates this thread may send, filled with the buyer's and the shop's names (inbox-whatsapp D3). */
async function choicesFor(orgId: string, target: ReplyTarget): Promise<ChatTemplateDTO[]> {
  if (target.kind !== CONVERSATION_KIND.DM) return [];
  if (!conversationSources.actions(target.platform, CONVERSATION_KIND.DM).includes(CONVERSATION_ACTION.SEND_TEMPLATE)) return [];
  const [shop] = await adminOrgService.summariesFor([orgId]);
  return whatsAppTemplateService.forChat(orgId, { customerName: target.personName, shopName: shop?.name ?? "" });
}

export const inboxTemplates = {
  /** The templates a member may send in this thread now, with their price and words (inbox-whatsapp D3; ux journey 3). */
  async choices(orgId: string, conversationId: string): Promise<ChatTemplateDTO[]> {
    const target = await conversationReplies.target(orgId, conversationId);
    if (!target) throw new NotFoundError(INBOX_SEND_COPY.conversationNotFound);
    return choicesFor(orgId, target);
  },

  /**
   * A template from the thread (inbox-whatsapp D3; spec R3, R8): through campaigns' one door, which checks
   * consent, how often and the spend limit and sends it, never through the source. Its words are stored sealed
   * as the buyer reads them (Q1); a refusal is a failed row carrying campaigns' reason. A repeated `clientId`
   * answers the first.
   */
  async send(orgId: string, memberId: string, conversationId: string, input: TemplateReplyInput): Promise<TemplateReplyDTO> {
    const dedupeKey = `${orgId}:template:${input.clientId}`;
    const answerOf = (row: Pick<SendRow, "id" | "state" | "sendAfter" | "errorCode">): TemplateReplyDTO => ({
      message: { id: row.id, state: row.state as MessageState, sendAfter: row.sendAfter?.toISOString() ?? null },
      errorCode: row.errorCode,
    });
    const target = await conversationReplies.target(orgId, conversationId);
    if (!target) throw new NotFoundError(INBOX_SEND_COPY.conversationNotFound);
    const earlier = await outboxRepository.findByDedupe(orgId, dedupeKey);
    if (earlier) {
      if (earlier.conversationId !== target.id) throw new NotFoundError(INBOX_SEND_COPY.messageNotFound);
      return answerOf(earlier);
    }
    if (target.kind !== CONVERSATION_KIND.DM || !conversationSources.actions(target.platform, CONVERSATION_KIND.DM).includes(CONVERSATION_ACTION.SEND_TEMPLATE)) {
      throw new ConflictError(INBOX_SEND_COPY.templateNotHere);
    }
    const template = (await choicesFor(orgId, target)).find((t) => t.id === input.templateId);
    if (!template) throw new DomainError(INBOX_SEND_COPY.templateNotChoosable, { field: "templateId" });

    // A buyer the shop holds no contact for has agreed to nothing: refused here, and no contact is made (Q13).
    const contactId = await audienceService.contactForChat(orgId, chatPerson(target));
    const answer = contactId
      ? await whatsAppSendService.deliverByWhatsApp({
          orgId,
          contactId,
          template: { name: template.name, language: template.language },
          values: template.values,
          purpose: template.category === MESSAGE_CATEGORY.UTILITY ? SEND_PURPOSE.UTILITY : SEND_PURPOSE.MARKETING,
          sourceRef: `inbox:${target.id}`,
          idempotencyKey: `inbox:${input.clientId}`,
        })
      : null;
    const queued = answer?.outcome === SEND_OUTCOME.SENT_QUEUED;
    // A send held at the limit would go on a later release while the thread shows it refused, and the member
    // chooses it again: withdrawn, so the thread's failed row is the whole truth (review, Q13).
    if (answer?.outcome === SEND_OUTCOME.HELD) await whatsAppSendService.withdrawHeld(orgId, answer.sendId);
    const errorCode = answer === null ? NO_CONTACT : answer.outcome === SEND_OUTCOME.SENT_QUEUED ? null : answer.reason;

    const id = randomUUID();
    const bodySealed = await seal.seal({ orgId, table: "Message", rowId: id }, template.preview);
    const now = new Date();
    const pausedUntil = queued ? new Date(now.getTime() + (await messagingSettingsService.get(orgId)).botPauseHours * 3_600_000) : null;
    const written = await prisma.$transaction(async (tx) => {
      await conversationRepository.lockFeed(tx, orgId);
      const ids = await messageRepository.insert(tx, [
        {
          id,
          conversationId: target.id,
          orgId,
          direction: MESSAGE_DIRECTION.OUT,
          author: MESSAGE_AUTHOR.MEMBER,
          memberId,
          kind: INBOX_MESSAGE_KIND.TEMPLATE,
          label: null,
          bodySealed,
          attachmentRef: null,
          refersTo: null,
          platformMessageId: null,
          dedupeKey,
          // Campaigns' job sends it: no inbox job is queued, so the row moves only on Meta's statuses.
          state: queued ? MESSAGE_STATE.QUEUED : MESSAGE_STATE.FAILED,
          sentAt: now,
          errorCode,
          // Only a queued send has statuses to come; a refused row must not be raised by one.
          templateSendId: queued ? answer.sendId : null,
        },
      ]);
      if (ids.size === 0) return false;
      if (pausedUntil) await conversationReplies.memberReplied(tx, orgId, target.id, pausedUntil);
      else await conversationRepository.touched(tx, [target.id]);
      return true;
    });
    if (!written) {
      const first = await outboxRepository.findByDedupe(orgId, dedupeKey);
      if (!first || first.conversationId !== target.id) throw new NotFoundError(INBOX_SEND_COPY.messageNotFound);
      return answerOf(first);
    }
    return { message: { id, state: queued ? MESSAGE_STATE.QUEUED : MESSAGE_STATE.FAILED, sendAfter: null }, errorCode };
  },

};
