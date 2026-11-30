import { ConflictError, NotFoundError } from "@server/shared/domain-error";
import { postDestinationRepository } from "./post-destination.repository";
import { statusMissed } from "./post-rules";
import { POST_COPY, POST_DESTINATION_KIND, POST_DESTINATION_STATE, type PostDestinationState, type StatusHandoffStateDTO } from "./post.types";

type Marked = typeof POST_DESTINATION_STATE.PUBLISHED | typeof POST_DESTINATION_STATE.SKIPPED;

/** The shop's word is the only signal: we cannot see WhatsApp (R5, Q4). */
async function mark(orgId: string, userId: string, postId: string, to: Marked, now: Date): Promise<StatusHandoffStateDTO> {
  const moved = await postDestinationRepository.markByHand(orgId, postId, POST_DESTINATION_KIND.WA_STATUS, to, userId, now);
  const current = await read(orgId, postId, now);
  // A repeated tap answers what the first one did.
  if (moved || current.state === to) return current;
  throw new ConflictError(POST_COPY.statusNotReady);
}

async function read(orgId: string, postId: string, now: Date): Promise<StatusHandoffStateDTO> {
  const row = await postDestinationRepository.findStatus(orgId, postId, POST_DESTINATION_KIND.WA_STATUS);
  if (!row) throw new NotFoundError(POST_COPY.notFound);
  const state = row.state as PostDestinationState;
  const dueAt = row.post.scheduledAt;
  return { postId, state, missed: statusMissed(state, dueAt, now), dueAt: dueAt?.toISOString() ?? null };
}

export const statusHandoffService = {
  read: (orgId: string, postId: string, now: Date = new Date()) => read(orgId, postId, now),

  /** "I've posted it" → Published, marked by this member. */
  markPosted: (orgId: string, userId: string, postId: string, now: Date = new Date()) =>
    mark(orgId, userId, postId, POST_DESTINATION_STATE.PUBLISHED, now),

  /** Mark as skipped → Skipped, kept with who said so. */
  markSkipped: (orgId: string, userId: string, postId: string, now: Date = new Date()) =>
    mark(orgId, userId, postId, POST_DESTINATION_STATE.SKIPPED, now),

  /** The bell's "still needs you?" for `post-due`, in one read (notifications-core Q10). */
  async stillDue(facts: ReadonlyArray<Record<string, string>>): Promise<boolean[]> {
    const ready = await postDestinationRepository.readyStatusPosts(
      facts.map((f) => f.postId ?? ""),
      POST_DESTINATION_KIND.WA_STATUS,
    );
    return facts.map((f) => ready.has(f.postId ?? ""));
  },
};
