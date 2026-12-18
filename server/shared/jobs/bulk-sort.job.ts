import { z } from "zod";
import type { JobSpec } from "./jobs.types";

/** Below every other job (default 0, sold-out pushes 10), so `notify.send` and `payment.reconcile` never wait behind a batch (bulk-photo-drop D5, H7). */
export const BULK_JOB_PRIORITY = -10;

export const bulkSortPayload = z.object({ orgId: z.string(), batchId: z.string() });
export type BulkSortPayload = z.infer<typeof bulkSortPayload>;

/**
 * "Sort this batch's photos into products" (bulk-photo-drop D3): enqueued in the transaction that moves the batch to
 * `SORTING`, grouped by shop. Two retries a minute apart; the handler is in `server/listing/listing.jobs.ts`.
 */
export const bulkSortSpec: JobSpec<BulkSortPayload> = {
  type: "listing.bulk-sort",
  schema: bulkSortPayload,
  group: (payload) => payload.orgId,
  priority: () => BULK_JOB_PRIORITY,
  retry: { limit: 2, delaySeconds: 60 },
};
