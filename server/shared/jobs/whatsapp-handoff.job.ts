import { z } from "zod";
import type { JobSpec } from "./jobs.types";

/**
 * What a WhatsApp number's setup hands on once it is connected (connect-whatsapp D3), shared so
 * channels never imports campaigns or the catalogue's handler. Queued in the transaction that turns
 * the number Connected, so each is asked once per connect.
 */

const connected = z.object({ orgId: z.string(), connectionId: z.string() });
export type WhatsAppConnectedPayload = z.infer<typeof connected>;

/** A job type the running worker may not know yet keeps retrying until the worker that handles it is up. */
const UNTIL_HANDLED = { limit: 12, delaySeconds: 60 };

/** Campaigns submits the starter templates the shop is missing (whatsapp-sending D5); handled in `server/campaigns/`. */
export const submitStartersSpec: JobSpec<WhatsAppConnectedPayload> = {
  type: "campaigns.submit-starters",
  schema: connected,
  group: (payload) => payload.orgId,
  retry: UNTIL_HANDLED,
};

/** The WhatsApp catalogue begins: settled, created or attached, then synced (whatsapp-catalogue D6). */
export const catalogueBeginSpec: JobSpec<WhatsAppConnectedPayload> = {
  type: "channels.catalogue-begin",
  schema: connected,
  group: (payload) => payload.orgId,
  retry: UNTIL_HANDLED,
};
