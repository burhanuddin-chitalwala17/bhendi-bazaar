import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";

/** The one way to reach `AutoReplyPending` (ADR-0003): a greeting waiting out its delay (D3). */

/** A row whose job never ran stops holding the chat quiet after this, so one lost job cannot mute it for good. */
const STALE_AFTER_MS = 10 * 60_000;

export const autoReplyPendingRepository = {
  async isPending(orgId: string, conversationId: string, now = new Date()): Promise<boolean> {
    return (await prisma.autoReplyPending.count({ where: { orgId, conversationId, dueAt: { gt: new Date(now.getTime() - STALE_AFTER_MS) } } })) > 0;
  },

  /** One greeting per chat at a time: only the insert that landed greets (hazard: two messages that both look first). */
  async claim(tx: Prisma.TransactionClient, orgId: string, conversationId: string, dueAt: Date): Promise<boolean> {
    const { count } = await tx.autoReplyPending.createMany({ data: [{ orgId, conversationId, dueAt }], skipDuplicates: true });
    return count === 1;
  },

  /** The greeting this job was enqueued for: the same chat and the same due time. */
  async holds(conversationId: string, dueAt: Date): Promise<boolean> {
    return (await prisma.autoReplyPending.count({ where: { conversationId, dueAt } })) > 0;
  },

  async release(conversationId: string, dueAt: Date): Promise<void> {
    await prisma.autoReplyPending.deleteMany({ where: { conversationId, dueAt } });
  },

  /** A stale row (its job lost) gives way to a new claim. */
  async clearStale(orgId: string, conversationId: string, now = new Date()): Promise<void> {
    await prisma.autoReplyPending.deleteMany({ where: { orgId, conversationId, dueAt: { lte: new Date(now.getTime() - STALE_AFTER_MS) } } });
  },
};
