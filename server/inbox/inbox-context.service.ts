import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { conversationCare, conversationRepository } from "./conversation.repository";
import { productContext, type ProductContextSource } from "./inbox.types";

/** What a chat is about (social-selling/product-answers D1): set by automations from something concrete, read back with the automatic reply's context. */
export const inboxContext = {
  /** Last one wins, with its source; false when the chat is not this shop's DM. */
  async setProductContext(orgId: string, conversationId: string, input: { productIds: readonly string[]; source: ProductContextSource }, now = new Date()): Promise<boolean> {
    const context = productContext.parse({ productIds: [...new Set(input.productIds)], source: input.source, at: now.toISOString() });
    return await prisma.$transaction(async (tx) => {
      await conversationRepository.lockFeed(tx, orgId);
      return await conversationCare.setProductContext(tx, orgId, conversationId, context as Prisma.InputJsonObject);
    });
  },
};
