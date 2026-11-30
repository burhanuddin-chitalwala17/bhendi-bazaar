import { notificationsService } from "@server/notifications/notifications.service";
import { NOTIFICATION_AUDIENCE, NOTIFICATION_KIND } from "@server/notifications/notification.types";
import { prisma } from "@server/shared/prisma";
import { destinationPlug, type PublishOutcome } from "./destinations";
import { postDestinationRepository } from "./post-destination.repository";
import { postRepository, type PostPublishRow } from "./post.repository";
import {
  POST_CLAIM_LEASE_MS,
  POST_COPY,
  POST_DESTINATION_STATE,
  POST_PUBLISH_ATTEMPTS_MAX,
  POST_STATE,
  type PostDestinationKind,
  type PostDestinationState,
  type PostState,
} from "./post.types";

/** Publishing a due post (post-composer D4; spec R7, R8; A-D8, A-D10). */

/** Thrown when a destination is to be tried again, so the queue's retry runs the job later. */
export class PublishRetryLater extends Error {
  constructor(postId: string) {
    super(`Post ${postId} has a destination to try again`);
    this.name = "PublishRetryLater";
  }
}

type Destination = PostPublishRow["destinations"][number];

async function publishOne(post: PostPublishRow, destination: Destination, now: Date): Promise<"retry" | "settled" | "skipped"> {
  if (!(await postDestinationRepository.claim(destination.id, now, new Date(now.getTime() - POST_CLAIM_LEASE_MS)))) {
    // Held by a live run: look again later, in case that run dies before answering.
    return destination.state === POST_DESTINATION_STATE.CLAIMED ? "retry" : "skipped";
  }
  const attempt = destination.attempts + 1;
  const plug = destinationPlug(destination.kind as PostDestinationKind);
  let outcome: PublishOutcome;
  try {
    // Schedule refused a destination without a plug; one gone since (a bad deploy) fails, never hangs.
    outcome = plug
      ? await plug.publish({
          id: destination.id,
          postId: post.id,
          orgId: post.orgId,
          kind: destination.kind as PostDestinationKind,
          caption: post.caption,
          mediaIds: post.mediaIds,
          productIds: post.productIds,
          fields: destination.fields,
          attempt,
          container: destination.containerId && destination.containerAt ? { id: destination.containerId, at: destination.containerAt } : null,
        }, {
          saveContainer: (containerId, at) => postDestinationRepository.recordContainer(destination.id, now, containerId, at),
        })
      : { result: "failed", code: "NO_PLUG", text: POST_COPY.placeUnavailable, temporary: false };
  } catch (error) {
    console.error(JSON.stringify({ scope: "social.publish", destinationId: destination.id, error: error instanceof Error ? error.name : "error" }));
    outcome = { result: "failed", code: "UNEXPECTED", text: POST_COPY.publishCrashed, temporary: true };
  }

  switch (outcome.result) {
    case "published":
      await postDestinationRepository.settle(destination.id, {
        state: POST_DESTINATION_STATE.PUBLISHED,
        platformId: outcome.platformId,
        permalink: outcome.permalink,
        errorCode: null,
        errorText: null,
        publishedAt: new Date(),
      });
      return "settled";
    case "ready":
      // Handed to the shop, who is told at once in the same transaction (whatsapp-status-kit D1, Q4, Q9); a
      // second run finds the claim gone and tells nobody, and the event key holds if it does not.
      await prisma.$transaction(async (tx) => {
        if (!(await postDestinationRepository.settle(destination.id, { state: POST_DESTINATION_STATE.READY, errorCode: null, errorText: null }, tx))) return;
        await notificationsService.emit(tx, {
          kind: NOTIFICATION_KIND.POST_DUE,
          orgId: post.orgId,
          audience: NOTIFICATION_AUDIENCE.SHOP_MEMBERS,
          facts: { postId: post.id },
          eventKey: `post-due:${destination.id}`,
        });
      });
      return "settled";
    case "waiting":
      // Not connected at its time (Q13): waits for the shop, not a failure and not retried.
      await postDestinationRepository.settle(destination.id, { state: POST_DESTINATION_STATE.WAITING });
      return "settled";
    case "failed": {
      const again = outcome.temporary && attempt < POST_PUBLISH_ATTEMPTS_MAX;
      await postDestinationRepository.settle(destination.id, {
        state: again ? POST_DESTINATION_STATE.QUEUED : POST_DESTINATION_STATE.FAILED,
        errorCode: outcome.code,
        errorText: outcome.text,
      });
      return again ? "retry" : "settled";
    }
  }
}

/** Where the post stands once its run ends: still going while a destination is, Saved while one waits. */
function postStateAfter(states: readonly PostDestinationState[]): PostState {
  if (states.some((s) => s === POST_DESTINATION_STATE.QUEUED || s === POST_DESTINATION_STATE.CLAIMED)) return POST_STATE.PUBLISHING;
  if (states.includes(POST_DESTINATION_STATE.WAITING)) return POST_STATE.SAVED;
  return POST_STATE.DONE;
}

export const postPublishService = {
  /**
   * The due job (D4): a stale version ends at once; otherwise each QUEUED destination, or one whose claim
   * outlived its lease, is claimed and its plug publishes it, one claim per destination however many jobs
   * run. A temporary failure goes back to QUEUED and the job throws for the queue's retry. Each plug takes
   * its own platform lane (A-D9) inside `publish`.
   */
  async publishDue(postId: string, version: number, now: Date = new Date()): Promise<{ stale: boolean; settled: number }> {
    if (!(await postRepository.startPublishing(postId, version))) return { stale: true, settled: 0 };
    const post = await postRepository.findForPublishing(postId);
    if (!post) return { stale: true, settled: 0 };
    let retry = false;
    let settled = 0;
    for (const destination of post.destinations) {
      if (destination.state !== POST_DESTINATION_STATE.QUEUED && destination.state !== POST_DESTINATION_STATE.CLAIMED) continue;
      const result = await publishOne(post, destination, now);
      if (result === "retry") retry = true;
      if (result === "settled") settled += 1;
    }
    await postRepository.settlePublishing(postId, version, postStateAfter(await postDestinationRepository.statesOf(postId)));
    if (retry) throw new PublishRetryLater(postId);
    return { stale: false, settled };
  },
};
