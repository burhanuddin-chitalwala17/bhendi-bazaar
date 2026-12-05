import { z } from "zod";
import type { JobSpec } from "@server/shared/jobs/jobs.types";

/**
 * A bulk run's background work (bulk-publish D2, D3): its page suggestions, and its send, each a batch at a time and
 * enqueuing the next, so a run interrupted half-way resumes where it stopped. The handlers are in channels.jobs.ts.
 */

const runPayload = z.object({ runId: z.string().min(1), orgId: z.string().min(1) });
type RunPayload = z.infer<typeof runPayload>;

/** Looks for each new listing's page on the marketplace, by barcode (D2); grouped per shop, as its publishes are. */
export const bulkSuggestSpec: JobSpec<RunPayload> = { type: "channels.bulk-suggest", schema: runPayload, group: (p) => p.orgId };

/** Hands each ticked product to marketplace-publish's own claim and send (D3). */
export const bulkSendSpec: JobSpec<RunPayload> = { type: "channels.bulk-send", schema: runPayload, group: (p) => p.orgId };

/** How many products one job takes before queuing the next: within one job's time, and Amazon's search pace. */
export const BULK_BATCH = 25;
