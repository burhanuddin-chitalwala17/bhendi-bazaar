/** Campaigns' worker registrations: the send job, the starter templates and both status sinks (whatsapp-sending D2, D5). Only the worker imports this file. */
import { registerJob } from "@server/shared/jobs/jobs.registry";
import { submitStartersSpec } from "@server/shared/jobs/whatsapp-handoff.job";
import { FACT_KIND } from "@server/shared/social-events/facts";
import { registerSink } from "@server/shared/social-events/sinks";
import { campaignRunSpec } from "./campaign-run.job";
import { campaignRunService } from "./campaign-run.service";
import { limitNoticeSpec } from "./limit-notice.job";
import { limitNoticeService } from "./limit-notice.service";
import { waSendSpec } from "./wa-send.job";
import { whatsAppDelivery } from "./whatsapp-delivery.service";
import { whatsAppTemplateService } from "./whatsapp-template.service";

/** After the inbox's: a status on an inbox message is the inbox's; ours carry our row id (A-D7). */
const AFTER_INBOX = 10;

export const waSendJob = registerJob({
  ...waSendSpec,
  handler: async ({ payload }) => {
    await whatsAppDelivery.run(payload.orgId, payload.sendId);
  },
});

/** The month's one limit notice to the shop (hub-marketing Q5); retried, and the hub's event key keeps it once. */
export const limitNoticeJob = registerJob({
  ...limitNoticeSpec,
  handler: async ({ payload }) => {
    await limitNoticeService.tell(payload.orgId, payload.month);
  },
});

registerSink({ name: "campaigns.message-status", kind: FACT_KIND.MESSAGE_STATUS, order: AFTER_INBOX, handle: (facts) => whatsAppDelivery.statuses(facts) });

/** On connect, and from channels' daily pass for every connected number: the templates brought into step (Q3, Q28). */
export const submitStartersJob = registerJob({
  ...submitStartersSpec,
  handler: async ({ payload }) => {
    await whatsAppTemplateService.reconcile(payload.orgId);
  },
});

registerSink({ name: "campaigns.template-status", kind: FACT_KIND.TEMPLATE_STATUS, order: 0, handle: (facts) => whatsAppTemplateService.statuses(facts) });

/** A confirmed campaign's run (whatsapp-campaigns D4): a failure is retried and resumes from the recipient rows. */
export const campaignRunJob = registerJob({
  ...campaignRunSpec,
  handler: async ({ payload }) => {
    await campaignRunService.run(payload);
  },
});
