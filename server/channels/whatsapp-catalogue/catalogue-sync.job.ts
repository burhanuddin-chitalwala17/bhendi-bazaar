import { z } from "zod";
import type { JobSpec } from "@server/shared/jobs/jobs.types";

const payload = z.object({ orgId: z.string(), connectionId: z.string() });
export type CatalogueSyncPayload = z.infer<typeof payload>;

/** One shop's WhatsApp catalogue brought in step (whatsapp-catalogue D4); handled in channels.jobs.ts. */
export const catalogueSyncSpec: JobSpec<CatalogueSyncPayload> = {
  type: "channels.catalogue-sync",
  schema: payload,
  group: (p) => p.orgId,
  retry: { limit: 8, delaySeconds: 60 },
};
