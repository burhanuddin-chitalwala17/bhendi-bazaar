import { notificationsService } from "@server/notifications/notifications.service";
import { NOTIFICATION_AUDIENCE, NOTIFICATION_KIND } from "@server/notifications/notification.types";
import { captionService } from "@server/content/caption.service";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { prisma } from "@server/shared/prisma";
import { destinationPlug, type PublishOutcome } from "./destinations";
import { postDestinationRepository } from "./post-destination.repository";
import { publishDueSpec } from "./post-publish.job";
import { postRepository, type PostPublishRow } from "./post.repository";
import {
  POST_CLAIM_LEASE_MS,
  POST_COPY,
  POST_DESTINATION_KIND,
  POST_DESTINATION_STATE,
  POST_LATE_AFTER_MS,
  POST_PUBLISH_ATTEMPTS_MAX,
  POST_RETRY_WINDOW_MS,
  POST_STATE,
  POST_SWEEP_GRACE_MS,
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
      await postDestinationRepository.settle(destination.id, { state: POST_DESTINATION_STATE.WAITING, offeredAt: null });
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

/** Where the post stands once its run ends: still going while a destination is, Saved while one needs the shop. */
function postStateAfter(states: readonly PostDestinationState[]): PostState {
  if (states.some((s) => s === POST_DESTINATION_STATE.QUEUED || s === POST_DESTINATION_STATE.CLAIMED)) return POST_STATE.PUBLISHING;
  if (states.some((s) => s === POST_DESTINATION_STATE.WAITING || s === POST_DESTINATION_STATE.HELD_PRICE || s === POST_DESTINATION_STATE.LATE)) {
    return POST_STATE.SAVED;
  }
  return POST_STATE.DONE;
}

/** "A post is held" (D6, D8), in the transaction that holds it; keyed by the hold, so a replay tells no one twice. */
async function tellHeld(tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], post: Pick<PostPublishRow, "id" | "orgId">, key: string): Promise<void> {
  await notificationsService.emit(tx, {
    kind: NOTIFICATION_KIND.POST_HELD,
    orgId: post.orgId,
    audience: NOTIFICATION_AUDIENCE.SHOP_MEMBERS,
    facts: { postId: post.id },
    eventKey: `post-held:${post.id}:${key}`,
  });
}

/** Due hours ago (the worker was down): the shop decides, as campaigns do, rather than posting a day late (D8). */
const isLate = (post: PostPublishRow, now: Date) =>
  post.state === POST_STATE.SCHEDULED && post.scheduledAt !== null && now.getTime() - post.scheduledAt.getTime() > POST_LATE_AFTER_MS;

/**
 * The price hold (D6, ai-images Q47): a caption stating a drafted price its product no longer has holds every
 * place that shows the caption (a story shows none) before any claim, unless the shop said "Publish as is" at
 * this version. Answers how many were held.
 */
async function holdForPrice(post: PostPublishRow, version: number): Promise<number> {
  if (post.priceAcceptedVersion === version) return 0;
  const showsCaption = post.destinations.some((d) => d.state === POST_DESTINATION_STATE.QUEUED && d.kind !== POST_DESTINATION_KIND.IG_STORY);
  if (!showsCaption || (await captionService.captionStillTrue(post.id, post.caption))) return 0;
  return await prisma.$transaction(async (tx) => {
    const held = await postDestinationRepository.holdQueued(post.id, POST_DESTINATION_STATE.HELD_PRICE, [POST_DESTINATION_KIND.IG_STORY], tx);
    if (held > 0) await tellHeld(tx, post, `price:${version}`);
    return held;
  });
}

export const postPublishService = {
  /**
   * The due job (D4): a stale version ends at once; one due hours ago is held for the shop (D8); otherwise
   * the price hold runs (D6), then each QUEUED destination, or one whose claim outlived its lease, is claimed
   * and its plug publishes it, one claim per destination however many jobs run. A temporary failure goes
   * back to QUEUED and the job throws for the queue's retry. Each plug takes its own platform lane (A-D9).
   */
  async publishDue(postId: string, version: number, now: Date = new Date()): Promise<{ stale: boolean; settled: number; held: number }> {
    const due = await postRepository.findForPublishing(postId);
    if (!due || due.version !== version) return { stale: true, settled: 0, held: 0 };
    if (isLate(due, now)) {
      const held = await prisma.$transaction(async (tx) => {
        if (!(await postRepository.holdLate(postId, version, tx))) return 0;
        const count = await postDestinationRepository.holdQueued(postId, POST_DESTINATION_STATE.LATE, [], tx);
        await tellHeld(tx, due, `late:${version}`);
        return count;
      });
      return { stale: false, settled: 0, held };
    }
    if (!(await postRepository.startPublishing(postId, version))) return { stale: true, settled: 0, held: 0 };
    const post = await postRepository.findForPublishing(postId);
    if (!post) return { stale: true, settled: 0, held: 0 };
    const held = await holdForPrice(post, version);
    let retry = false;
    let settled = 0;
    const current = held > 0 ? await postRepository.findForPublishing(postId) : post;
    for (const destination of current?.destinations ?? []) {
      if (destination.state !== POST_DESTINATION_STATE.QUEUED && destination.state !== POST_DESTINATION_STATE.CLAIMED) continue;
      const result = await publishOne(post, destination, now);
      if (result === "retry") retry = true;
      if (result === "settled") settled += 1;
    }
    await postRepository.settlePublishing(postId, version, postStateAfter(await postDestinationRepository.statesOf(postId)));
    if (retry) throw new PublishRetryLater(postId);
    return { stale: false, settled, held };
  },

  /**
   * The post sweep (Q17, A-D10): asks again for each due post whose job was lost, and each publishing post
   * a run left behind, at the version it holds. The job decides: on time it publishes, hours late it holds
   * (D8), and a claim still live is left alone.
   */
  async sweep(now: Date = new Date()): Promise<{ asked: number }> {
    const lost = await postRepository.lostDue(
      new Date(now.getTime() - POST_SWEEP_GRACE_MS),
      new Date(now.getTime() - POST_RETRY_WINDOW_MS),
      new Date(now.getTime() - POST_CLAIM_LEASE_MS),
      SWEEP_BATCH,
    );
    for (const post of lost) await enqueue(prisma, publishDueSpec, { postId: post.id, orgId: post.orgId, version: post.version });
    return { asked: lost.length };
  },
};

/** Posts asked again per sweep; more wait for the next. */
const SWEEP_BATCH = 200;
