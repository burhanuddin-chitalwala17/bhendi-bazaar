import { z } from "zod";
import type { JobSpec } from "./jobs.types";

/**
 * Social's jobs that other domains queue (post-composer D5, Q14, Q17), shared so channels never imports
 * social: the architecture's D2 breaks the cycle the same way. Handlers are in `server/social/social.jobs.ts`.
 */

const connectionReady = z.object({ orgId: z.string().min(1), platform: z.string().min(1) });
export type ConnectionReadyPayload = z.infer<typeof connectionReady>;

/**
 * A shop's platform connection became healthy (Q14): queued by the connect flows in the transaction that
 * makes it so. Social offers the shop its posts waiting for it; nothing is published by itself (Q13).
 */
export const connectionReadySpec: JobSpec<ConnectionReadyPayload> = {
  type: "social.connection-ready",
  schema: connectionReady,
  group: (payload) => payload.orgId,
  retry: { limit: 12, delaySeconds: 60 },
};

const noPayload = z.object({});

/** The post sweep (Q17): asks again for a due post whose job was lost, and holds one hours late (D8). */
export const postSweepSpec: JobSpec<z.infer<typeof noPayload>> = { type: "social.post-sweep", schema: noPayload };
