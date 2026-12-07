import { conversationSources } from "@server/channels/conversation-source.service";
import { prisma } from "@server/shared/prisma";
import { conversationRepository } from "./conversation.repository";
import { nameLater } from "./inbox-naming.job";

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

  /**
   * Threads from before naming existed, or whose person never wrote again: each queued once, so the worker names
   * them at its own pace with the job's retries. The one-a-day slot keeps a second run from asking twice.
   */
  async queueUnnamed(platforms: readonly string[], max = 1000): Promise<number> {
    const threads = await conversationRepository.unnamedThreads(platforms.filter((p) => conversationSources.namesPeople(p)), max);
    for (const thread of threads) await prisma.$transaction((tx) => nameLater(tx, { orgId: thread.orgId, conversationId: thread.id }));
    return threads.length;
  },
};
