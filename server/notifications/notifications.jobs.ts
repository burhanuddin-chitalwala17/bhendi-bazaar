import { registerJob } from "@server/shared/jobs/jobs.registry";
import { orgEmailChangedSpec } from "@server/shared/jobs/org-email-changed.job";
import { emailService } from "@server/notifications/email.service";
import { noticeSendSpec } from "@server/notifications/notice.job";
import { deliverSpec, waFallbackSpec } from "@server/notifications/delivery.job";
import { notificationsService } from "@server/notifications/notifications.service";
import { digestSpec } from "@server/notifications/digest.job";
import { registerStillOpenChecks } from "@server/notifications/still-open.registry";
import { socialRetentionSpec } from "@server/shared/jobs/social-retention.job";
import { cartLeftSpec, endingSoonSpec, offerStartedSpec, outbidSpec, priceCutSpec, restockedSpec } from "@server/shared/jobs/demand-alerts.job";
import { demandAlertsService, fanOutSpec } from "@server/notifications/demand-alerts.service";

/**
 * The notice to a shop's old address (org-profile D7, Q25). Idempotent on the job id: the
 * provider's idempotency key is derived from it, so at-least-once delivery sends one email.
 */
export const orgEmailChangedJob = registerJob({
  ...orgEmailChangedSpec,
  handler: async ({ jobId, payload }) => {
    await emailService.sendOrgEmailChanged(payload.oldEmail, { shopName: payload.shopName }, jobId);
  },
});

/** A parcel notice queued before the move onto the hub: its row became the delivery of the same id (D6). */
export const noticeSendJob = registerJob({
  ...noticeSendSpec,
  handler: ({ payload }) => notificationsService.deliver(payload.noticeId),
});

/** Sends one hub delivery. Idempotent on the delivery, not the job: a settled row is skipped (notifications-core D2). */
export const deliverJob = registerJob({
  ...deliverSpec,
  handler: ({ payload }) => notificationsService.deliver(payload.deliveryId),
});

/** An order update not delivered on WhatsApp within 15 minutes goes by email (order-updates D3). Idempotent on the email row's unique key. */
export const waFallbackJob = registerJob({
  ...waFallbackSpec,
  handler: ({ payload }) => notificationsService.checkWhatsApp(payload.deliveryId),
});

/** The 9 am email (notifications-core D4). Idempotent on the rows: a covered row is settled, so a twin run sends nothing. */
export const digestJob = registerJob({
  ...digestSpec,
  handler: async ({ jobId, payload }) => {
    registerStillOpenChecks();
    const outcome = await notificationsService.sendDigest(payload.date);
    console.log(`[jobs] notify.digest ${jobId}: ${JSON.stringify({ date: payload.date, ...outcome })}`);
  },
});

/** Social selling's aged rows deleted once a day (social-selling D15): today the hub's, after 13 months (D7, Q7). */
export const socialRetentionJob = registerJob({
  ...socialRetentionSpec,
  handler: async ({ jobId }) => {
    const events = await notificationsService.retention();
    console.log(`[jobs] social.retention ${jobId}: ${JSON.stringify({ notificationEvents: events })}`);
  },
});

/**
 * Demand alerts' triggers (demand-alerts D1) and their fan-out (D2). Each is idempotent on the happening: a trigger's
 * event keys come from its job id or its facts, so a redelivered job writes no event twice.
 */
export const priceCutJob = registerJob({ ...priceCutSpec, handler: async ({ jobId, payload }) => void (await demandAlertsService.priceCut(jobId, payload.cuts)) });
export const offerStartedJob = registerJob({ ...offerStartedSpec, handler: async ({ payload }) => void (await demandAlertsService.offerStarted(payload.promotionId, payload.startsAt)) });
export const restockedJob = registerJob({ ...restockedSpec, handler: async ({ jobId, payload }) => void (await demandAlertsService.restocked(jobId, payload.productIds)) });
export const cartLeftJob = registerJob({ ...cartLeftSpec, handler: async ({ payload }) => void (await demandAlertsService.cartLeft(payload.cartId, payload.version)) });
export const outbidJob = registerJob({ ...outbidSpec, handler: async ({ payload }) => void (await demandAlertsService.outbid(payload.eventId, payload.bidId, payload.outbidBidId)) });
export const endingSoonJob = registerJob({ ...endingSoonSpec, handler: async ({ payload }) => void (await demandAlertsService.endingSoon(payload.eventId, payload.endAt)) });
export const fanOutJob = registerJob({ ...fanOutSpec, handler: async ({ payload }) => void (await demandAlertsService.fanOutPage(payload)) });
