import { conversationSources } from "@server/channels/conversation-source.service";
import { prisma } from "@server/shared/prisma";
import { conversationRepository } from "./conversation.repository";

/** The platform could not give the profile now; the queue asks again. */
export class ProfileLaterError extends Error {
  constructor() {
    super("The person's profile could not be read now");
    this.name = "ProfileLaterError";
  }
}

/**
 * A DM thread with neither name nor handle, named from the person's profile through the platform's source
 * (inbox-core Q15, inbox-instagram Q16). Only empty fields are written, so nothing the platform sent is replaced.
 */
export const inboxNaming = {
  async name(orgId: string, conversationId: string): Promise<"named" | "already" | "none"> {
    const thread = await conversationRepository.awaitingName(orgId, conversationId);
    if (!thread) return "already";
    const answer = await conversationSources.personProfile(orgId, thread.platform, thread.connectionId, thread.personKey);
    if (answer.outcome === "later") throw new ProfileLaterError();
    if (answer.outcome === "none" || (!answer.name && !answer.handle)) return "none";
    const named = await prisma.$transaction(async (tx) => {
      await conversationRepository.lockFeed(tx, orgId);
      return conversationRepository.namedFromProfile(tx, orgId, conversationId, { name: answer.name, handle: answer.handle });
    });
    return named ? "named" : "already";
  },
};
