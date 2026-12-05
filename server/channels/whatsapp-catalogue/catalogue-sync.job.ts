import { z } from "zod";
import type { JobSpec } from "@server/shared/jobs/jobs.types";

/** `skipped`: a replace from Skip on an unreadable catalogue, which reopens unreadable (import D6). */
const payload = z.object({ orgId: z.string(), connectionId: z.string(), skipped: z.boolean().optional() });
export type CatalogueSyncPayload = z.infer<typeof payload>;

/** One shop's WhatsApp catalogue brought in step (whatsapp-catalogue D4); handled in channels.jobs.ts. */
export const catalogueSyncSpec: JobSpec<CatalogueSyncPayload> = {
  type: "channels.catalogue-sync",
  schema: payload,
  group: (p) => p.orgId,
  retry: { limit: 8, delaySeconds: 60 },
};

/** whatsapp-catalogue-import's Done handed over: the settled catalogue replaced by our products (import D4). */
export const catalogueReplaceSpec: JobSpec<CatalogueSyncPayload> = {
  type: "channels.catalogue-replace",
  schema: payload,
  group: (p) => p.orgId,
  retry: { limit: 8, delaySeconds: 60 },
};

/** One number's nightly full pass (whatsapp-catalogue D5), queued by the daily pass at its slot. */
export const catalogueFullSpec: JobSpec<CatalogueSyncPayload> = {
  type: "channels.catalogue-full",
  schema: payload,
  group: (p) => p.orgId,
  retry: { limit: 8, delaySeconds: 60 },
};
