import { decryptSecret, encryptSecret } from "@server/shared/crypto";
import { prisma } from "@server/shared/prisma";
import { channelConnectionRepository } from "./channel-connection.repository";
import { CONNECTION_STATE } from "./channel-connection.types";
import { socialPlan } from "./channel-plan";
import { enqueueReconcile, enqueueReconcileNow } from "./instagram-reconcile.job";
import { recoveredEvents } from "./instagram/recovered-events";
import { metaDrainService } from "./meta-drain.service";
import { metaEventRepository } from "./meta-event.repository";
import { MetaError } from "./providers/meta/errors";
import { createGraphClient } from "./providers/meta/graph-client";
import { instagramMessaging, type InstagramMessaging, type ReadConversation } from "./providers/meta/instagram-messaging";
import { META_LIMITS } from "./providers/meta/meta-limits";
import type { IgAccess } from "./providers/meta/instagram-access";
import { SOCIAL_ERROR, SOCIAL_PLATFORM } from "./social/types";

/**
 * Instagram's webhooks are known to miss messages (INTEGRATIONS.md), so the account's conversations
 * are re-read every 15 minutes while it had a message in the last 7 days (inbox-instagram D5, R7).
 * What is read is stored as Meta's own events under the webhook's keys and drained as they are.
 */

const DAY_MS = 86_400_000;
/** A conversation idle this long stops the chain; the next message starts it again. */
const ACTIVE_MS = META_LIMITS.instagramHumanAgentDays.value * DAY_MS;
/** Read again a little before the last run, so a message written while it read is not stepped over. */
const OVERLAP_MS = 5 * 60_000;
/** A run reads at most 250 conversations, in small pages (Q17); the sweep's next run goes on from there at once. */
export const RECONCILE_MAX_PAGES = Math.ceil(250 / META_LIMITS.instagramConversationsPerPage.value);

/** Where a run starts: a sweep's cursor, and where in Instagram's pages, if it goes on from a run cut short. */
export interface ReconcileFrom {
  since: Date;
  after?: string | null;
  sweepStartedAt?: Date | null;
}

export type ReconcileOutcome =
  | { outcome: "read"; stored: number; read: number; next: boolean; truncated: boolean }
  /** Not connected, no token, or Social selling off: the chain ends. */
  | { outcome: "stopped" }
  /** Instagram refused: access to messages is off (D6). The card and tab say so. */
  | { outcome: "messages-off"; next: boolean }
  /** Instagram did not answer; the next run tries again. */
  | { outcome: "unavailable"; next: boolean };

export function instagramReconcileService(deps: { messaging?: InstagramMessaging } = {}) {
  const messaging = deps.messaging ?? instagramMessaging(createGraphClient());

  /**
   * What changed since the cursor, when the newest conversation read last moved (null: none read),
   * and the page cursor to go on from when the page limit came first.
   */
  async function readSince(
    access: IgAccess,
    since: Date,
    from: string | null,
    connectionId: string,
  ): Promise<{ changed: ReadConversation[]; newest: Date | null; rest: string | null }> {
    const read: ReadConversation[] = [];
    let after = from;
    let rest: string | null = null;
    for (let page = 0; ; page++) {
      const answer: Awaited<ReturnType<InstagramMessaging["conversations"]>> = await messaging.conversations(access, after, connectionId);
      read.push(...answer.conversations);
      // Newest first: once one is older than the cursor, so is every one after it.
      if (!answer.after || answer.conversations.some((c) => c.updatedAt < since)) break;
      if (page + 1 >= RECONCILE_MAX_PAGES) {
        rest = answer.after;
        break;
      }
      after = answer.after;
    }
    const newest = read.reduce<Date | null>((at, c) => (!at || c.updatedAt > at ? c.updatedAt : at), null);
    return { changed: read.filter((c) => c.updatedAt >= since), newest, rest };
  }

  return {
    async reconcile(connectionId: string, from: ReconcileFrom, now = new Date()): Promise<ReconcileOutcome> {
      const { since } = from;
      const sweepStartedAt = from.sweepStartedAt ?? now;
      const row = await channelConnectionRepository.secretsById(connectionId);
      if (!row || row.channel !== SOCIAL_PLATFORM.INSTAGRAM || row.state !== CONNECTION_STATE.CONNECTED || !row.accessToken) {
        return { outcome: "stopped" };
      }
      if (!(await socialPlan.can(row.orgId))) return { outcome: "stopped" };
      const connection = await channelConnectionRepository.byId(connectionId);
      const accountId = connection?.externalAccountId;
      if (!accountId) return { outcome: "stopped" };

      const base = { connectionId, orgId: row.orgId };
      /** A run that read nothing keeps its sweep's cursor, so what it missed is read next time; a week of failures ends it. */
      const retry = async () => {
        if (now.getTime() - since.getTime() >= ACTIVE_MS) return false;
        await enqueueReconcile(prisma, { ...base, since: since.toISOString() });
        return true;
      };

      let conversations: ReadConversation[];
      let newest: Date | null;
      let rest: string | null;
      try {
        ({ changed: conversations, newest, rest } = await readSince({ token: decryptSecret(row.accessToken), accountId }, since, from.after ?? null, connectionId));
      } catch (error) {
        if (!(error instanceof MetaError)) throw error;
        if (error.code === SOCIAL_ERROR.AUTH) return { outcome: "stopped" };
        if (error.code === SOCIAL_ERROR.PERMISSION) {
          await channelConnectionRepository.markMessagesOff(connectionId, now);
          return { outcome: "messages-off", next: await retry() };
        }
        return { outcome: "unavailable", next: await retry() };
      }
      // Instagram answered the read: message access is on.
      await channelConnectionRepository.markMessageArrived(connectionId, null, now);

      const events = recoveredEvents(accountId, conversations, since);
      const stored = await metaEventRepository.storeOnce(
        events.map((event) => ({
          product: SOCIAL_PLATFORM.INSTAGRAM,
          field: event.field,
          connectionId,
          externalAccountId: accountId,
          dedupeKey: event.dedupeKey,
          occurredAt: event.occurredAt,
          sealedPayload: encryptSecret(JSON.stringify(event.payload)),
        })),
      );
      if (stored > 0) await metaDrainService.request(connectionId, row.orgId);

      if (rest) {
        await enqueueReconcileNow(prisma, { ...base, since: since.toISOString(), after: rest, sweepStartedAt: sweepStartedAt.toISOString() });
        return { outcome: "read", stored, read: events.length, next: true, truncated: true };
      }
      // A run going on from a cut-short one has seen only older pages: the sweep's first run judged activity.
      const active = from.after ? true : newest !== null && now.getTime() - newest.getTime() < ACTIVE_MS;
      if (active) await enqueueReconcile(prisma, { ...base, since: new Date(sweepStartedAt.getTime() - OVERLAP_MS).toISOString() });
      return { outcome: "read", stored, read: events.length, next: active, truncated: false };
    },

    /**
     * An Instagram message arrived: start the chain if none is running. The first run reads back a
     * little before the message, so one missed just before it is found too.
     */
    async start(connectionId: string, orgId: string, firstMessageAt: Date): Promise<void> {
      await enqueueReconcile(prisma, { connectionId, orgId, since: new Date(firstMessageAt.getTime() - OVERLAP_MS).toISOString() });
    },
  };
}

export const instagramReconcile = instagramReconcileService();
