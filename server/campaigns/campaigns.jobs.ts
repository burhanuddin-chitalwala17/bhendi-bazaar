/** Campaigns' worker registrations: the send job and the status sink (whatsapp-sending D2). Only the worker imports this file. */
import { registerJob } from "@server/shared/jobs/jobs.registry";
import { FACT_KIND } from "@server/shared/social-events/facts";
import { registerSink } from "@server/shared/social-events/sinks";
import { waSendSpec } from "./wa-send.job";
import { whatsAppDelivery } from "./whatsapp-delivery.service";

/** After the inbox's: a status on an inbox message is the inbox's; ours carry our row id (A-D7). */
const AFTER_INBOX = 10;

export const waSendJob = registerJob({
  ...waSendSpec,
  handler: async ({ payload }) => {
    await whatsAppDelivery.run(payload.orgId, payload.sendId);
  },
});

registerSink({ name: "campaigns.message-status", kind: FACT_KIND.MESSAGE_STATUS, order: AFTER_INBOX, handle: (facts) => whatsAppDelivery.statuses(facts) });
