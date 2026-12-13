import { z } from "zod";
import type { JobSpec } from "@server/shared/jobs/jobs.types";

export const limitNoticePayload = z.object({ orgId: z.string(), month: z.string() });
export type LimitNoticePayload = z.infer<typeof limitNoticePayload>;

/**
 * The shop told it reached its monthly spending limit (whatsapp-sending D4, hub-marketing Q5): enqueued in the
 * transaction that claimed the month's notice, so it goes exactly once. Handler in `campaigns.jobs.ts`.
 */
export const limitNoticeSpec: JobSpec<LimitNoticePayload> = {
  type: "campaigns.limit-notice",
  schema: limitNoticePayload,
  group: (payload) => payload.orgId,
};
