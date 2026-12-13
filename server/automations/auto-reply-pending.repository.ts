import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";

/** The one way to reach `AutoReplyPending` (ADR-0003): a chat's one greeting, waiting out its delay, then settled (D3, Q17). */

/** A row whose job never ran stops holding the chat quiet after this, so one lost job cannot mute it for good. */
const STALE_AFTER_MS = 10 * 60_000;

export const autoReplyPendingRepository = {
  async isPending(orgId: string, conversationId: string, now = new Date()): Promise<boolean> {
    return (await prisma.autoReplyPending.count({ where: { orgId, conversationId, settledAt: null, dueAt: { gt: new Date(now.getTime() - STALE_AFTER_MS) } } })) > 0;
  },

  /** One greeting per chat, ever: only the insert that landed greets (hazard: two messages that both look first, in any order). */
  async claim(tx: Prisma.TransactionClient, orgId: string, conversationId: string, dueAt: Date): Promise<boolean> {
    const { count } = await tx.autoReplyPending.createMany({ data: [{ orgId, conversationId, dueAt }], skipDuplicates: true });
    return count === 1;
  },

  /** The greeting this job was enqueued for: the same chat and the same due time. */
  async holds(conversationId: string, dueAt: Date): Promise<boolean> {
    return (await prisma.autoReplyPending.count({ where: { conversationId, dueAt, settledAt: null } })) > 0;
  },

  /** Kept, not deleted: an older message arriving after the greeting went must find the chat already claimed (Q17). */
  async settle(conversationId: string, dueAt: Date, now = new Date()): Promise<void> {
    await prisma.autoReplyPending.updateMany({ where: { conversationId, dueAt, settledAt: null }, data: { settledAt: now } });
  },

  /** A stale row (its job lost) gives way to a new claim; a settled one never does. */
  async clearStale(orgId: string, conversationId: string, now = new Date()): Promise<void> {
    await prisma.autoReplyPending.deleteMany({ where: { orgId, conversationId, settledAt: null, dueAt: { lte: new Date(now.getTime() - STALE_AFTER_MS) } } });
  },
};
