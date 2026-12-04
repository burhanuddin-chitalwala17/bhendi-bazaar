import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { messagingSettingsService } from "@server/campaigns/messaging-settings.service";
import { mediaAssetService } from "@server/catalog/media-asset.service";
import { conversationSources } from "@server/channels/conversation-source.service";
import { CONVERSATION_ACTION, FREE_REPLY_WINDOWS, SOCIAL_ERROR, type ConversationRef, type ReplyWindow } from "@server/channels/conversation-source.types";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { enqueue } from "@server/shared/jobs";
import { prisma } from "@server/shared/prisma";
import { seal } from "@server/shared/seal/seal";
import type { PrivateReplyInput, ReplyInput } from "@/lib/validation/schemas/inbox-reply.schema";
import { conversationReplies, conversationRepository, type ReplyTarget } from "./conversation.repository";
import { inboxSendSpec } from "./inbox-send.job";
import {
  AUTO_RETRY_SECONDS,
  AUTOMATIC_RATE_LIMIT_ATTEMPTS,
  AUTOMATIC_RETRY_CAP_SECONDS,
  BUSY_RETRY_SECONDS,
  HOLD_SECONDS,
  INBOX_SEND_COPY,
  MAX_AUTO_ATTEMPTS,
  replyButtons,
  type AutomaticPrivateReply,
  type PrivateReplyDTO,
  type PrivateReplyRefusal,
  type ReplyButtons,
  type SentReplyDTO,
  type UndoneReplyDTO,
} from "./inbox-send.types";
import {
  automaticKey,
  CONVERSATION_KIND,
  INBOX_MESSAGE_KIND,
  MESSAGE_AUTHOR,
  MESSAGE_DIRECTION,
  MESSAGE_STATE,
  PREVIEW_CHARS,
  type InboxMessageKind,
  type MessageState,
} from "./inbox.types";
import { messageRepository, outboxRepository, type SendRow } from "./message.repository";
import { previewOf } from "./message-rows";

/**
 * Sending from the inbox (social-selling inbox-core D6; R5, R9; Q9, Q16): a member's reply is a held
 * row and its job, written together; the job releases it at the hold's end, claims it, and calls the
 * platform through the `ConversationSource` port. A duplicate message is worse than a missing one
 * (ADR-0090): only a platform's "not sent" is retried, once.
 */

/** The platform said nothing went: the one automatic retry may follow (Q9). */
const NOT_SENT_RETRYABLE = new Set<string>([SOCIAL_ERROR.RATE_LIMITED, SOCIAL_ERROR.UNAVAILABLE]);

/**
 * An automatic private reply waits out the rate limit (comment-automations R7, Q13): a viral post's DMs drain
 * over hours and none is dropped. Any other reply keeps its one retry (Q9).
 */
const waitsOutRateLimit = (row: Pick<SendRow, "author">, privateReplyTo: string | null, error: string) =>
  row.author === MESSAGE_AUTHOR.AUTOMATIC && privateReplyTo !== null && error === SOCIAL_ERROR.RATE_LIMITED;
const retryPause = (waits: boolean, attempts: number) =>
  waits ? Math.min(AUTO_RETRY_SECONDS * 2 ** attempts, AUTOMATIC_RETRY_CAP_SECONDS) : AUTO_RETRY_SECONDS;

const later = (seconds: number) => new Date(Date.now() + seconds * 1000);

/** Until when a member's reply pauses automatic replies: the shop's own setting on Messaging settings (enquiry Q5, Q7). */
async function pauseAfterMemberReply(orgId: string): Promise<Date> {
  return later((await messagingSettingsService.get(orgId)).botPauseHours * 3600);
}
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The queue wakes a worker at once only for a job due now; a delayed one waits for its 5-minute backstop
 * poll. So a send's job is queued due now and waits out the row's `sendAfter` itself, up to this long.
 */
const MAX_INLINE_WAIT_MS = 30_000;
/** The release is on the database's clock: a worker a little ahead looks again this often, this many times. */
const RELEASE_LOOKS = 5;
const RELEASE_LOOK_MS = 500;

const kindOf = (kind: string): ConversationRef["kind"] => (kind === CONVERSATION_KIND.COMMENT ? CONVERSATION_KIND.COMMENT : CONVERSATION_KIND.DM);

const refOf = (target: Pick<ReplyTarget, "connectionId" | "kind" | "personKey" | "threadKey" | "postRef">): ConversationRef => ({
  connectionId: target.connectionId,
  kind: kindOf(target.kind),
  personKey: target.personKey,
  threadKey: target.threadKey,
  postRef: target.postRef,
});

const windowOf = (target: Pick<ReplyTarget, "platform" | "kind" | "lastInboundAt">): ReplyWindow | null =>
  conversationSources.window(target.platform, { kind: kindOf(target.kind), lastInboundAt: target.lastInboundAt, now: new Date() });

const dto = (row: Pick<SendRow, "id" | "state" | "sendAfter">): SentReplyDTO => ({
  id: row.id,
  state: row.state as MessageState,
  sendAfter: row.sendAfter?.toISOString() ?? null,
});

/** A row's buttons as the source takes them; a shape that no longer reads sends the words alone rather than nothing. */
function buttonsOf(json: Prisma.JsonValue | null): ReplyButtons {
  const parsed = replyButtons.safeParse(json ?? []);
  return parsed.success ? parsed.data : [];
}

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

/** One step of the row's life with its conversation bumped, and its next job (due now) when it has one. */
async function step(
  orgId: string,
  messageId: string,
  write: (tx: Prisma.TransactionClient) => Promise<{ conversationId: string } | null>,
  next = false,
): Promise<boolean> {
  return await prisma.$transaction(async (tx) => {
    await conversationRepository.lockFeed(tx, orgId);
    const moved = await write(tx);
    if (!moved) return false;
    await conversationRepository.touched(tx, [moved.conversationId]);
    if (next) await enqueue(tx, inboxSendSpec, { messageId, orgId });
    return true;
  });
}

const requeueAt = (orgId: string, messageId: string, at: Date) =>
  prisma.$transaction((tx) => enqueue(tx, inboxSendSpec, { messageId, orgId }, { startAfter: at }));

/** Releases a held row at its hold's end. False when it is gone (Undo won) or the wait was handed back to the queue. */
async function release(orgId: string, messageId: string): Promise<boolean> {
  for (let look = 0; look < RELEASE_LOOKS; look++) {
    if (await step(orgId, messageId, (tx) => outboxRepository.releaseHeld(tx, orgId, messageId))) return true;
    const still = await outboxRepository.find(orgId, messageId);
    if (still?.state !== MESSAGE_STATE.HELD) return false;
    await sleep(RELEASE_LOOK_MS);
  }
  const still = await outboxRepository.find(orgId, messageId);
  if (still?.state === MESSAGE_STATE.HELD) await requeueAt(orgId, messageId, later(1));
  return false;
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

  /** The `inbox.send` job: the row's next step, safe to run again (jobs run at least once). */
  async deliver(orgId: string, messageId: string): Promise<void> {
    const row = await outboxRepository.find(orgId, messageId);
    if (!row) return;

    // A hold, a busy lane or the automatic retry's pause: waited out here, or handed back to the queue when long.
    const waiting = row.state === MESSAGE_STATE.HELD || row.state === MESSAGE_STATE.QUEUED;
    const wait = waiting && row.sendAfter ? row.sendAfter.getTime() - Date.now() : 0;
    if (wait > MAX_INLINE_WAIT_MS) return void (await requeueAt(orgId, messageId, row.sendAfter!));
    if (wait > 0) await sleep(wait);

    if (row.state === MESSAGE_STATE.HELD) {
      if (!(await release(orgId, messageId))) return;
    } else if (row.state === MESSAGE_STATE.CLAIMED) {
      // A try that died between the claim and the answer may have reached the buyer (ADR-0090).
      await step(orgId, messageId, (tx) => outboxRepository.markUncertain(tx, orgId, messageId));
      return;
    } else if (row.state !== MESSAGE_STATE.QUEUED) {
      return;
    }

    const failBeforeCall = (code: string) =>
      step(orgId, messageId, (tx) => outboxRepository.markFailed(tx, orgId, messageId, [MESSAGE_STATE.QUEUED], code));
    // A private reply answers a comment: the DM it opens has no window of its own (its 7 days were checked when written).
    const privateReplyTo = row.conversation.kind === CONVERSATION_KIND.DM ? row.refersTo : null;
    const window = windowOf(row.conversation);
    if (!privateReplyTo && window && !FREE_REPLY_WINDOWS.includes(window.state)) return void (await failBeforeCall(SOCIAL_ERROR.WINDOW_CLOSED));
    let imageUrl: string | null = null;
    if (row.kind === INBOX_MESSAGE_KIND.IMAGE && row.attachmentRef) {
      const asset = await mediaAssetService.findReadyImage(orgId, { assetId: row.attachmentRef });
      // Retired from the library during the hold.
      if (!asset) return void (await failBeforeCall(SOCIAL_ERROR.REFUSED));
      imageUrl = asset.ref;
    }

    // Opened before the claim: a body that will not open must not leave a claimed row that looks half-sent.
    const text = row.bodySealed ? await seal.open({ orgId, table: "Message", rowId: row.id }, row.bodySealed) : null;
    const claimed = await prisma.$transaction(async (tx) => {
      await conversationRepository.lockFeed(tx, orgId);
      return outboxRepository.claim(tx, orgId, messageId);
    });
    if (!claimed) return;
    const result = await conversationSources.send(orgId, row.conversation.platform, {
      messageId,
      conversation: refOf(row.conversation),
      text,
      imageUrl,
      window: window?.state ?? FREE_REPLY_WINDOWS[0],
      privateReplyTo,
      buttons: buttonsOf(row.buttons),
    });

    switch (result.outcome) {
      case "sent": {
        const at = new Date();
        const preview = previewOf(text, PREVIEW_CHARS);
        const previewSealed = preview ? await seal.seal({ orgId, table: "Conversation", rowId: row.conversationId }, preview) : null;
        await prisma.$transaction(async (tx) => {
          await conversationRepository.lockFeed(tx, orgId);
          await outboxRepository.markSent(tx, orgId, messageId, result.platformMessageId, at);
          await conversationRepository.arrived(tx, row.conversationId, { at, inbound: false, kind: row.kind as InboxMessageKind, previewSealed });
        });
        return;
      }
      case "busy":
        await step(orgId, messageId, (tx) => outboxRepository.unclaimUntried(tx, orgId, messageId, later(BUSY_RETRY_SECONDS)), true);
        return;
      case "not-sent":
        const waits = waitsOutRateLimit(row, privateReplyTo, result.error);
        if (NOT_SENT_RETRYABLE.has(result.error) && claimed.sendAttempts < (waits ? AUTOMATIC_RATE_LIMIT_ATTEMPTS : MAX_AUTO_ATTEMPTS)) {
          const after = later(result.retryAfterSeconds ?? retryPause(waits, claimed.sendAttempts));
          await step(orgId, messageId, (tx) => outboxRepository.requeueNotSent(tx, orgId, messageId, result.error, after), true);
          return;
        }
        await step(orgId, messageId, (tx) => outboxRepository.markFailed(tx, orgId, messageId, [MESSAGE_STATE.CLAIMED], result.error));
        return;
      case "uncertain":
        await step(orgId, messageId, (tx) => outboxRepository.markUncertain(tx, orgId, messageId));
        return;
    }
  },
};
