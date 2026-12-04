import { z } from "zod";
import type { JobSpec } from "@server/shared/jobs/jobs.types";

const payload = z.object({ orgId: z.string().min(1), runId: z.string().min(1) });
export type FirstOfferPayload = z.infer<typeof payload>;

/** A first offer's day: up to 100 sends, then the next morning (audience D5). Handled in `audience.jobs.ts`. */
export const firstOfferSpec: JobSpec<FirstOfferPayload> = {
  type: "audience.first-offer",
  schema: payload,
  group: (p) => p.orgId,
  // A run left without its job stays RUNNING and blocks the shop's next Send: retried as the handoff jobs are.
  retry: { limit: 12, delaySeconds: 60 },
};
