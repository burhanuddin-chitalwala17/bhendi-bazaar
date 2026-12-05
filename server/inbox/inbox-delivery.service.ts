import type { Prisma } from "@prisma/client";
import { mediaAssetService } from "@server/catalog/media-asset.service";
import { conversationSources } from "@server/channels/conversation-source.service";
import { FREE_REPLY_WINDOWS, SOCIAL_ERROR, type ConversationRef, type ReplyWindow } from "@server/channels/conversation-source.types";
import { enqueue } from "@server/shared/jobs";
import { prisma } from "@server/shared/prisma";
import { seal } from "@server/shared/seal/seal";
import { conversationRepository, type ReplyTarget } from "./conversation.repository";
import { inboxSendSpec } from "./inbox-send.job";
import {
  AUTO_RETRY_SECONDS,
  AUTOMATIC_RATE_LIMIT_ATTEMPTS,
  AUTOMATIC_RETRY_CAP_SECONDS,
  BUSY_RETRY_SECONDS,
  MAX_AUTO_ATTEMPTS,
  replyButtons,
  type ReplyButtons,
} from "./inbox-send.types";
import { CONVERSATION_KIND, INBOX_MESSAGE_KIND, MESSAGE_AUTHOR, MESSAGE_STATE, PREVIEW_CHARS, type InboxMessageKind } from "./inbox.types";
import { outboxRepository, type SendRow } from "./message.repository";
import { previewOf } from "./message-rows";

/**
 * The `inbox.send` job's half of sending (inbox-core D6): a written row released, claimed and taken to the
 * platform. Writing the row is `inbox-send.service.ts`; the steps both halves take are exported from here.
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

export const later = (seconds: number) => new Date(Date.now() + seconds * 1000);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The queue wakes a worker at once only for a job due now; a delayed one waits for its 5-minute backstop
 * poll. So a send's job is queued due now and waits out the row's `sendAfter` itself, up to this long.
 */
const MAX_INLINE_WAIT_MS = 30_000;
/** The release is on the database's clock: a worker a little ahead looks again this often, this many times. */
const RELEASE_LOOKS = 5;
const RELEASE_LOOK_MS = 500;

export const kindOf = (kind: string): ConversationRef["kind"] => (kind === CONVERSATION_KIND.COMMENT ? CONVERSATION_KIND.COMMENT : CONVERSATION_KIND.DM);

export const refOf = (target: Pick<ReplyTarget, "connectionId" | "kind" | "personKey" | "threadKey" | "postRef">): ConversationRef => ({
  connectionId: target.connectionId,
  kind: kindOf(target.kind),
  personKey: target.personKey,
  threadKey: target.threadKey,
  postRef: target.postRef,
});

export const windowOf = (target: Pick<ReplyTarget, "platform" | "kind" | "lastInboundAt">): ReplyWindow | null =>
  conversationSources.window(target.platform, { kind: kindOf(target.kind), lastInboundAt: target.lastInboundAt, now: new Date() });

/** A row's buttons as the source takes them; a shape that no longer reads sends the words alone rather than nothing. */
function buttonsOf(json: Prisma.JsonValue | null): ReplyButtons {
  const parsed = replyButtons.safeParse(json ?? []);
  return parsed.success ? parsed.data : [];
}

/** One step of the row's life with its conversation bumped, and its next job (due now) when it has one. */
export async function step(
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

export const inboxDelivery = {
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
