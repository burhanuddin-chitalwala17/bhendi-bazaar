import { prisma } from "@server/shared/prisma";

/** The one way to reach `AutoReplyPending` (ADR-0003): a greeting waiting out its delay (D3). Unit 2 writes it. */
export const autoReplyPendingRepository = {
  async isPending(orgId: string, conversationId: string): Promise<boolean> {
    return (await prisma.autoReplyPending.count({ where: { orgId, conversationId } })) > 0;
  },
};
