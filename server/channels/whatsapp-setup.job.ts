import { z } from "zod";
import type { JobSpec } from "@server/shared/jobs/jobs.types";

export const whatsappSetupPayload = z.object({ connectionId: z.string(), orgId: z.string() });
export type WhatsAppSetupPayload = z.infer<typeof whatsappSetupPayload>;

/**
 * Making a claimed WhatsApp number ready (connect-whatsapp D3), enqueued by the sign-up in the
 * transaction that claims it; handled in channels.jobs.ts. Retries back off from 10 seconds, past
 * `SETUP_GIVE_UP_MS`, after which the next try ends the setup failed.
 */
export const whatsappSetupSpec: JobSpec<WhatsAppSetupPayload> = {
  type: "channels.whatsapp-setup",
  schema: whatsappSetupPayload,
  group: (payload) => payload.orgId,
  retry: { limit: 10, delaySeconds: 10 },
};
