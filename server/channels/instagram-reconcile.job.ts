import { z } from "zod";
import { enqueue, enqueueLater, type EnqueueTx } from "@server/shared/jobs/jobs.enqueue";
import type { JobSpec } from "@server/shared/jobs/jobs.types";

export const reconcilePayload = z.object({
  connectionId: z.string(),
  orgId: z.string(),
  /** Conversations updated before this were read by the previous sweep. */
  since: z.string().datetime(),
  /** A sweep cut short by its page limit goes on from Instagram's page cursor, and its start time becomes the next `since`. */
  after: z.string().optional(),
  sweepStartedAt: z.string().datetime().optional(),
});
export type ReconcilePayload = z.infer<typeof reconcilePayload>;

/**
 * Instagram's conversations re-read for what its webhooks missed (inbox-instagram D5; A-D11). It
 * queues its next run itself while the account is active; no schedule slot. Handler in channels.jobs.ts.
 */
export const instagramReconcileSpec: JobSpec<ReconcilePayload> = {
  type: "channels.ig-reconcile",
  schema: reconcilePayload,
  group: (payload) => payload.orgId,
};

export const RECONCILE_EVERY_SECONDS = 15 * 60;

/**
 * The next run, 15 minutes on. One per connection per 15-minute slot: a chain the inbox's messages
 * start while one is already running merges into it rather than doubling the reads.
 */
export async function enqueueReconcile(db: EnqueueTx, payload: ReconcilePayload): Promise<boolean> {
  return enqueueLater(db, instagramReconcileSpec, payload, {
    afterSeconds: RECONCILE_EVERY_SECONDS,
    onePerSeconds: RECONCILE_EVERY_SECONDS,
    slot: payload.connectionId,
  });
}

/** The rest of a sweep that hit its page limit, at once: a 15-minute wait would leave its older conversations unread. */
export async function enqueueReconcileNow(db: EnqueueTx, payload: ReconcilePayload): Promise<void> {
  await enqueue(db, instagramReconcileSpec, payload);
}
