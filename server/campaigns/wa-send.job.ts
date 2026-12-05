import { z } from "zod";
import type { JobSpec } from "@server/shared/jobs/jobs.types";

export const waSendPayload = z.object({ orgId: z.string(), sendId: z.string() });
export type WaSendPayload = z.infer<typeof waSendPayload>;

/**
 * One queued `WhatsAppSend` taken to Meta (whatsapp-sending D2), enqueued in the transaction that
 * queued the row; also the late look at a send whose answer was lost. Handler in `campaigns.jobs.ts`.
 */
export const waSendSpec: JobSpec<WaSendPayload> = {
  type: "campaigns.wa-send",
  schema: waSendPayload,
  group: (payload) => payload.orgId,
};
