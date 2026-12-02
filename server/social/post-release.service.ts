import { ConflictError, DomainError } from "@server/shared/domain-error";
import { fromIndiaMinute } from "@server/shared/india-time";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { prisma } from "@server/shared/prisma";
import type { PostReleaseInput } from "@/lib/validation/schemas/post.schema";
import { destinationPlug } from "./destinations";
import { publishDueSpec } from "./post-publish.job";
import { scheduleTimeProblem } from "./post-rules";
import { postDestinationRepository } from "./post-destination.repository";
import { postRepository } from "./post.repository";
import { sweepAfter } from "./post-sweep";
import {
  POST_COPY,
  POST_DESTINATION_STATE,
  type PostDestinationKind,
  type PostReleaseResultDTO,
} from "./post.types";

/** Posts waiting for the shop, and the shop's Post now or a time for them (post-composer D5, D6, D8; Q13). */

class ReleaseMoved extends Error {}

export const postReleaseService = {
  /**
   * `connection ready` (D5, Q14): the shop's waiting destinations whose place now connects are offered,
   * counted on the card, Home and the Saved tab. Nothing is published by itself (Q13).
   */
  async offer(orgId: string, now: Date = new Date()): Promise<number> {
    const connectable: PostDestinationKind[] = [];
    for (const kind of await postDestinationRepository.waitingKinds(orgId)) {
      const plug = destinationPlug(kind);
      if (plug && !(await plug.connectionNeeded(orgId))) connectable.push(kind);
    }
    return await postDestinationRepository.offerWaiting(orgId, connectable, now);
  },

  /**
   * Post now or a time for destinations waiting under Saved (D5), held for a price (D6) or late (D8), in bulk
   * from the Saved tab. A waiting one whose place is still not connected refuses the whole call before
   * anything moves. Each post is released at the version read, so a post changed meanwhile is skipped, never
   * overwritten. `asIs` is "Publish as is" (D6); `caption` and `version` are Update price's rewrite.
   */
  async release(
    orgId: string,
    input: PostReleaseInput,
    now: Date = new Date(),
    rewrite?: { postId: string; version: number; caption: string },
  ): Promise<PostReleaseResultDTO> {
    let at = now;
    if (input.at) {
      const picked = fromIndiaMinute(input.at);
      const problem = scheduleTimeProblem(picked, now);
      if (problem) throw new DomainError(problem, { field: "at" });
      if (picked > now) at = picked;
    }
    const rows = await postDestinationRepository.releasable(orgId, input.destinationIds);
    if (rows.length === 0) throw new ConflictError(POST_COPY.notReleasable);
    for (const row of rows) {
      // A failed place's platform may have gone too (Q22): its Publish now waits for Reconnect, as a waiting one does.
      if (row.state !== POST_DESTINATION_STATE.WAITING && row.state !== POST_DESTINATION_STATE.FAILED) continue;
      const plug = destinationPlug(row.kind as PostDestinationKind);
      if (!plug || (await plug.connectionNeeded(orgId))) throw new DomainError(POST_COPY.notConnected, { field: "destinationIds" });
    }
    const byPost = new Map<string, { version: number; ids: string[] }>();
    for (const row of rows) {
      const entry = byPost.get(row.postId) ?? { version: row.post.version, ids: [] };
      entry.ids.push(row.id);
      byPost.set(row.postId, entry);
    }
    const result: PostReleaseResultDTO = { released: [], skipped: [] };
    for (const [postId, { version, ids }] of byPost) {
      const caption = rewrite?.postId === postId ? rewrite.caption : undefined;
      if (rewrite?.postId === postId && rewrite.version !== version) {
        result.skipped.push(postId);
        continue;
      }
      const released = await prisma
        .$transaction(async (tx) => {
          if (!(await postRepository.releaseIfVersion(orgId, postId, version, { scheduledAt: at, priceAccepted: input.asIs, caption }, tx))) return false;
          // A destination that moved since it was read undoes the post's release too: nothing queued for nothing.
          if ((await postDestinationRepository.release(postId, ids, tx)) !== ids.length) throw new ReleaseMoved();
          await enqueue(tx, publishDueSpec, { postId, orgId, version: version + 1 }, { startAfter: at });
          await sweepAfter(tx, postId, at, now);
          return true;
        })
        .catch((error: unknown) => {
          if (error instanceof ReleaseMoved) return false;
          throw error;
        });
      result[released ? "released" : "skipped"].push(postId);
    }
    return result;
  },

  /** Update price on a held post (D6, journey 5): its held places go now with the caption rewritten at `version`. */
  async releaseWithCaption(orgId: string, postId: string, version: number, caption: string, now: Date = new Date()): Promise<boolean> {
    const held = await postDestinationRepository.heldForPrice(orgId, postId);
    if (held.length === 0) return false;
    const result = await this.release(orgId, { destinationIds: held, at: null, asIs: false }, now, { postId, version, caption });
    if (result.released.length === 0) throw new ConflictError(POST_COPY.stale);
    return true;
  },

  /** The bell's "A post is held" still needs the shop while a destination of the post is held (notifications-core Q10). */
  async stillHeld(facts: ReadonlyArray<Record<string, unknown>>): Promise<boolean[]> {
    const ids = facts.map((f) => (typeof f.postId === "string" ? f.postId : ""));
    const held = await postDestinationRepository.heldPosts(ids.filter(Boolean));
    return ids.map((id) => held.has(id));
  },
};
