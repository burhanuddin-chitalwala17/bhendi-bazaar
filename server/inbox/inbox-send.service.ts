import { randomUUID } from "node:crypto";
import { messagingSettingsService } from "@server/campaigns/messaging-settings.service";
import { mediaAssetService } from "@server/catalog/media-asset.service";
import { conversationSources } from "@server/channels/conversation-source.service";
import { CONVERSATION_ACTION, FREE_REPLY_WINDOWS } from "@server/channels/conversation-source.types";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { enqueue } from "@server/shared/jobs";
import { prisma } from "@server/shared/prisma";
import { seal } from "@server/shared/seal/seal";
import type { PrivateReplyInput, ReplyInput } from "@/lib/validation/schemas/inbox-reply.schema";
import { conversationReplies, conversationRepository, type ReplyTarget } from "./conversation.repository";
import { inboxDelivery, kindOf, later, refOf, step, windowOf } from "./inbox-delivery.service";
import { inboxSendSpec } from "./inbox-send.job";
import {
  HOLD_SECONDS,
  INBOX_SEND_COPY,
  replyButtons,
  type AutomaticPrivateReply,
  type PrivateReplyDTO,
  type PrivateReplyRefusal,
  type ReplyButtons,
  type SentReplyDTO,
  type UndoneReplyDTO,
} from "./inbox-send.types";
import { automaticKey, CONVERSATION_KIND, INBOX_MESSAGE_KIND, MESSAGE_AUTHOR, MESSAGE_DIRECTION, MESSAGE_STATE, type MessageState } from "./inbox.types";
import { messageRepository, outboxRepository, type SendRow } from "./message.repository";

/**
 * Sending from the inbox (social-selling inbox-core D6; R5, R9; Q9, Q16): a member's reply is a held
 * row and its job, written together; the job releases it at the hold's end, claims it, and calls the
 * platform through the `ConversationSource` port. A duplicate message is worse than a missing one
 * (ADR-0090): only a platform's "not sent" is retried, once.
 */

/** Until when a member's reply pauses automatic replies: the shop's own setting on Messaging settings (enquiry Q5, Q7). */
async function pauseAfterMemberReply(orgId: string): Promise<Date> {
  return later((await messagingSettingsService.get(orgId)).botPauseHours * 3600);
}

const dto = (row: Pick<SendRow, "id" | "state" | "sendAfter">): SentReplyDTO => ({
  id: row.id,
  state: row.state as MessageState,
  sendAfter: row.sendAfter?.toISOString() ?? null,
});

/** A free reply goes only where the platform allows one now (D3, Q7); the server checks, whatever the box showed. */
function assertCanReply(target: ReplyTarget): void {
  if (!conversationSources.has(target.platform)) throw new ConflictError(INBOX_SEND_COPY.platformNotReady);
  const window = windowOf(target);
  if (!window || !FREE_REPLY_WINDOWS.includes(window.state)) throw new ConflictError(INBOX_SEND_COPY.windowShut);
}

async function queueRow(input: {
  orgId: string;
  target: ReplyTarget;
  dedupeKey: string;
  author: typeof MESSAGE_AUTHOR.MEMBER | typeof MESSAGE_AUTHOR.AUTOMATIC;
  memberId: string | null;
  text: string | null;
  mediaId: string | null;
  hold: boolean;
  /** An automatic reply that a member's reply, landed meanwhile, must cancel (enquiry-autoreplies Q2). */
  unlessPaused?: boolean;
  buttons?: ReplyButtons;
}): Promise<SentReplyDTO> {
  const { orgId, target } = input;
  const existing = await outboxRepository.findByDedupe(orgId, input.dedupeKey);
  if (existing) {
    if (existing.conversationId !== target.id) throw new NotFoundError(INBOX_SEND_COPY.messageNotFound);
    return dto(existing);
  }
  const id = randomUUID();
  // Sealed before the transaction opens, as every sealed write here is.
  const bodySealed = input.text ? await seal.seal({ orgId, table: "Message", rowId: id }, input.text) : null;
  const now = new Date();
  const sendAfter = input.hold ? later(HOLD_SECONDS) : null;
  const pausedUntil = input.author === MESSAGE_AUTHOR.MEMBER ? await pauseAfterMemberReply(orgId) : null;
  const state = input.hold ? MESSAGE_STATE.HELD : MESSAGE_STATE.QUEUED;
  const written = await prisma.$transaction(async (tx) => {
    await conversationRepository.lockFeed(tx, orgId);
    // Checked under the lock a member's send takes, so a reply landing between decision and send always wins.
    if (input.unlessPaused && (await conversationReplies.botPaused(tx, orgId, target.id, now))) throw new ConflictError(INBOX_SEND_COPY.botPaused);
    const ids = await messageRepository.insert(tx, [
      {
        id,
        conversationId: target.id,
        orgId,
        direction: MESSAGE_DIRECTION.OUT,
        author: input.author,
        memberId: input.memberId,
        kind: input.mediaId ? INBOX_MESSAGE_KIND.IMAGE : INBOX_MESSAGE_KIND.TEXT,
        label: null,
        bodySealed,
        attachmentRef: input.mediaId,
        refersTo: null,
        platformMessageId: null,
        dedupeKey: input.dedupeKey,
        state,
        sentAt: now,
        sendAfter,
        ...(input.buttons?.length ? { buttons: replyButtons.parse(input.buttons) } : {}),
      },
    ]);
    // A second tap racing the first: the first's row and job stand.
    if (ids.size === 0) return false;
    if (pausedUntil) {
      await conversationReplies.memberReplied(tx, orgId, target.id, pausedUntil);
    } else {
      await conversationRepository.touched(tx, [target.id]);
    }
    await enqueue(tx, inboxSendSpec, { messageId: id, orgId });
    return true;
  });
  if (!written) {
    const first = await outboxRepository.findByDedupe(orgId, input.dedupeKey);
    if (!first || first.conversationId !== target.id) throw new NotFoundError(INBOX_SEND_COPY.messageNotFound);
    return dto(first);
  }
  return { id, state, sendAfter: sendAfter?.toISOString() ?? null };
}

const REFUSAL_COPY: Record<PrivateReplyRefusal, string> = {
  "not-ready": INBOX_SEND_COPY.platformNotReady,
  "not-here": INBOX_SEND_COPY.commentNotYetHere,
  closed: INBOX_SEND_COPY.privateReplyClosed,
  taken: INBOX_SEND_COPY.privateReplyTaken,
};

/**
 * A comment thread's one private reply, by a member (`memberId`) or an automation (null). The claim, the DM
 * thread and the queued row are one transaction (inbox-instagram D3); only a member's pauses automatic replies.
 */
async function answerPrivately(input: {
  orgId: string;
  target: ReplyTarget;
  dedupeKey: string;
  memberId: string | null;
  text: string;
}): Promise<AutomaticPrivateReply> {
  const { orgId, target, dedupeKey, memberId } = input;
  const commentId = target.threadKey.replace(/^comment:/, "");
  // A double tap (or a re-run) answers the first; the same key on another comment is not that reply.
  const again = async () => {
    const first = await outboxRepository.findByDedupe(orgId, dedupeKey);
    return first && first.refersTo === commentId ? { outcome: "queued" as const, reply: { message: dto(first), conversationId: first.conversationId } } : null;
  };
  const earlier = await again();
  if (earlier) return earlier;

  if (!conversationSources.actions(target.platform, CONVERSATION_KIND.COMMENT).includes(CONVERSATION_ACTION.PRIVATE_REPLY)) {
    return { outcome: "not-ready" };
  }
  // Until the top comment lands, the thread may be keyed on whoever replied first: no DM is filed under them.
  const comment = await messageRepository.inThread(orgId, target.id, { platformMessageId: commentId });
  if (!comment?.sentAt) return { outcome: "not-here" };
  const closesAt = conversationSources.privateReplyClosesAt(target.platform, comment.sentAt);
  if (!closesAt || closesAt.getTime() <= Date.now()) return { outcome: "closed" };

  const id = randomUUID();
  const bodySealed = await seal.seal({ orgId, table: "Message", rowId: id }, input.text);
  const now = new Date();
  const paused = memberId ? await pauseAfterMemberReply(orgId) : null;
  const dmId = await prisma.$transaction(async (tx) => {
    await conversationRepository.lockFeed(tx, orgId);
    const dm = await conversationRepository.ensure(tx, {
      orgId,
      connectionId: target.connectionId,
      platform: target.platform,
      kind: CONVERSATION_KIND.DM,
      threadKey: `dm:${target.personKey}`,
      personKey: target.personKey,
      personName: target.personName,
      personHandle: target.personHandle,
      personPhone: null,
      postRef: null,
      at: now,
      accountRef: target.accountRef,
    });
    // Returned null, so nothing above commits: the DM thread made above rolls back with the refusal.
    if (!(await conversationReplies.claimPrivateReply(tx, orgId, target.id, dm, now))) throw new PrivateReplyTaken();
    const written = await messageRepository.insert(tx, [
      {
        id,
        conversationId: dm,
        orgId,
        direction: MESSAGE_DIRECTION.OUT,
        author: memberId ? MESSAGE_AUTHOR.MEMBER : MESSAGE_AUTHOR.AUTOMATIC,
        memberId,
        kind: INBOX_MESSAGE_KIND.TEXT,
        label: null,
        bodySealed,
        attachmentRef: null,
        refersTo: commentId,
        platformMessageId: null,
        dedupeKey,
        state: MESSAGE_STATE.QUEUED,
        sentAt: now,
        sendAfter: null,
      },
    ]);
    // The key is taken already (another reply's): the claim rolls back with it.
    if (written.size === 0) throw new PrivateReplyTaken();
    if (paused) {
      await conversationReplies.memberReplied(tx, orgId, target.id, paused);
      await conversationReplies.memberReplied(tx, orgId, dm, paused);
    } else {
      await conversationRepository.touched(tx, [target.id, dm]);
    }
    await enqueue(tx, inboxSendSpec, { messageId: id, orgId });
    return dm;
  }).catch(async (error: unknown) => {
    if (!(error instanceof PrivateReplyTaken)) throw error;
    return null;
  });
  if (dmId) return { outcome: "queued", reply: { message: { id, state: MESSAGE_STATE.QUEUED, sendAfter: null }, conversationId: dmId } };
  // A double tap racing the first: the first's reply stands.
  return (await again()) ?? { outcome: "taken" };
}

/** Thrown inside the transaction so it rolls back; never leaves this module. */
class PrivateReplyTaken extends Error {}

export const inboxSendService = {
  /** A member's reply (R5): held seven seconds with Undo (Q16); a double tap with the same client id is one reply. */
  async send(orgId: string, memberId: string, conversationId: string, input: ReplyInput): Promise<SentReplyDTO> {
    const target = await conversationReplies.target(orgId, conversationId);
    if (!target) throw new NotFoundError(INBOX_SEND_COPY.conversationNotFound);
    assertCanReply(target);
    // Instagram refuses an image on a public comment reply.
    if (input.mediaId && target.kind === CONVERSATION_KIND.COMMENT) throw new DomainError(INBOX_SEND_COPY.noPictureOnComment, { field: "mediaId" });
    if (input.mediaId && !(await mediaAssetService.findReadyImage(orgId, { assetId: input.mediaId }))) {
      throw new DomainError(INBOX_SEND_COPY.mediaNotInLibrary, { field: "mediaId" });
    }
    return await queueRow({
      orgId,
      target,
      dedupeKey: `${orgId}:member:${input.clientId}`,
      author: MESSAGE_AUTHOR.MEMBER,
      memberId,
      text: input.text || null,
      mediaId: input.mediaId ?? null,
      hold: true,
    });
  },

  /**
   * An automatic reply (automations): no hold, no pause, Needs you untouched. `key` is the caller's
   * own idempotency key, so a re-run of its job sends once.
   */
  async sendAutomatic(input: { orgId: string; conversationId: string; key: string; text: string; unlessPaused?: boolean; buttons?: ReplyButtons }): Promise<SentReplyDTO> {
    const target = await conversationReplies.target(input.orgId, input.conversationId);
    if (!target) throw new NotFoundError(INBOX_SEND_COPY.conversationNotFound);
    assertCanReply(target);
    return await queueRow({
      orgId: input.orgId,
      target,
      dedupeKey: automaticKey(input.orgId, input.key),
      author: MESSAGE_AUTHOR.AUTOMATIC,
      memberId: null,
      text: input.text,
      mediaId: null,
      hold: false,
      unlessPaused: input.unlessPaused,
      buttons: input.buttons,
    });
  },

  /** "typing…" in a DM while an automatic greeting waits (enquiry-autoreplies D3): a courtesy, never an error. */
  async typing(orgId: string, conversationId: string): Promise<void> {
    const target = await conversationReplies.target(orgId, conversationId);
    if (!target || kindOf(target.kind) !== CONVERSATION_KIND.DM) return;
    await conversationSources.typing(orgId, target.platform, refOf(target));
  },

  /**
   * A comment answered by one DM (inbox-instagram D3; R4, A4). The comment thread's claim, the DM thread
   * and the queued reply are one transaction, so a second private reply is refused before anything is
   * called. Not held: Undo would have to give the one claim back (decisions Q12).
   */
  async privateReply(orgId: string, memberId: string, conversationId: string, input: PrivateReplyInput): Promise<PrivateReplyDTO> {
    const target = await conversationReplies.target(orgId, conversationId);
    if (!target) throw new NotFoundError(INBOX_SEND_COPY.conversationNotFound);
    if (target.kind !== CONVERSATION_KIND.COMMENT) throw new ConflictError(INBOX_SEND_COPY.notAComment);
    const answer = await answerPrivately({ orgId, target, dedupeKey: `${orgId}:member:${input.clientId}`, memberId, text: input.text });
    if (answer.outcome === "queued") return answer.reply;
    throw new ConflictError(REFUSAL_COPY[answer.outcome]);
  },

  /**
   * A comment answered by one DM from an automation (comment-automations D4): the same one claim as a
   * member's, unheld, pausing nothing. `key` is the caller's own idempotency key, so a re-run queues once.
   * Answers a refusal rather than throwing: each is an outcome the caller records.
   */
  async privateReplyAutomatic(input: { orgId: string; platform: string; commentId: string; key: string; text: string }): Promise<AutomaticPrivateReply> {
    const thread = await conversationReplies.commentThread(input.orgId, input.platform, input.commentId);
    const target = thread ? await conversationReplies.target(input.orgId, thread.id) : null;
    if (!target) return { outcome: "not-here" };
    return await answerPrivately({ orgId: input.orgId, target, dedupeKey: automaticKey(input.orgId, input.key), memberId: null, text: input.text });
  },

  /**
   * A public reply under a comment from an automation (comment-automations R4): its words in the comment's
   * own thread, once per `key`. False when the thread is not here or takes no reply now; the DM stands either way.
   */
  async publicReplyAutomatic(input: { orgId: string; platform: string; commentId: string; key: string; text: string }): Promise<boolean> {
    const thread = await conversationReplies.commentThread(input.orgId, input.platform, input.commentId);
    if (!thread) return false;
    try {
      await inboxSendService.sendAutomatic({ orgId: input.orgId, conversationId: thread.id, key: input.key, text: input.text });
      return true;
    } catch (error) {
      if (error instanceof ConflictError || error instanceof NotFoundError) return false;
      throw error;
    }
  },

  /**
   * An automatic reply to a person's DM thread, found by the key their message carried (consent-core D3's
   * confirming reply). Null when the shop has no such thread.
   */
  async sendAutomaticToPerson(input: { orgId: string; platform: string; personKey: string; key: string; text: string }): Promise<SentReplyDTO | null> {
    const conversationId = await conversationReplies.dmOf(input.orgId, input.platform, input.personKey);
    if (!conversationId) return null;
    return await inboxSendService.sendAutomatic({ orgId: input.orgId, conversationId, key: input.key, text: input.text });
  },

  /** Undo (Q16): a held reply is cancelled and its text and picture go back in the box; once released, it is too late. */
  async undo(orgId: string, messageId: string): Promise<UndoneReplyDTO> {
    const row = await outboxRepository.find(orgId, messageId);
    if (!row || row.author !== MESSAGE_AUTHOR.MEMBER) throw new NotFoundError(INBOX_SEND_COPY.messageNotFound);
    if (!(await step(orgId, messageId, (tx) => outboxRepository.cancelHeld(tx, orgId, messageId)))) {
      throw new ConflictError(INBOX_SEND_COPY.alreadySent);
    }
    const text = row.bodySealed ? await seal.open({ orgId, table: "Message", rowId: row.id }, row.bodySealed) : "";
    return { text, mediaId: row.attachmentRef };
  },

  /** Try again (R9): the same failed row, queued now, with its automatic retry restored. */
  async retry(orgId: string, messageId: string): Promise<SentReplyDTO> {
    const row = await outboxRepository.find(orgId, messageId);
    if (!row || row.author !== MESSAGE_AUTHOR.MEMBER) throw new NotFoundError(INBOX_SEND_COPY.messageNotFound);
    // Requeued, a template would leave through the source as free words: it is chosen again instead (D3).
    if (row.kind === INBOX_MESSAGE_KIND.TEMPLATE) throw new ConflictError(INBOX_SEND_COPY.templateNoRetry);
    if (!(await step(orgId, messageId, (tx) => outboxRepository.requeueFailed(tx, orgId, messageId), true))) {
      throw new ConflictError(INBOX_SEND_COPY.notFailed);
    }
    return { id: row.id, state: MESSAGE_STATE.QUEUED, sendAfter: null };
  },

  /** The `inbox.send` job (D6), whose steps are in `inbox-delivery.service.ts`. */
  deliver: inboxDelivery.deliver,
};
