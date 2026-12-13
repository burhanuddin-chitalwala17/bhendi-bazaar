import { registerJob } from "@server/shared/jobs";
import { checkoutOptInSpec } from "@server/shared/jobs/checkout-opt-in.job";
import { registerForgetter } from "@server/shared/social-events/forget";
import { registerRetainer } from "@server/shared/social-events/retention";
import { audienceService } from "./audience.service";
import { checkoutOptInService } from "./checkout-opt-in.service";
import { importContactsSpec } from "./contact-import.job";
import { contactImportService } from "./contact-import.service";
import { firstOfferSpec } from "./first-offer.job";
import { firstOfferService } from "./first-offer.service";
import "./audience.sinks";

/** Consent history past three years, deleted by the daily `social.retention` pass (consent-core D6). */
registerRetainer({ name: "audience.consent-history", run: (now) => audienceService.retention(now) });

/**
 * A person to forget: their back-in-stock requests (product-answers D5) and, on WhatsApp, their contacts and
 * consent, leaving the phone hash so an upload cannot add them back (consent-core Q10). A Meta request's
 * app-scoped id matches no contact, so it removes nothing there; a person who wrote to us does.
 */
registerForgetter({
  name: "audience",
  forget: async (platform, platformUserId) => {
    await audienceService.forgetRequests(platform, platformUserId);
    if (platform === "whatsapp") {
      await audienceService.forgetPerson(platformUserId.startsWith("+") ? { phoneE164: platformUserId } : { bsuid: platformUserId });
    }
  },
});

/** A ticked checkout box on a paid order (audience D1, Q8); a replay changes nothing. */
export const checkoutOptInJob = registerJob({
  ...checkoutOptInSpec,
  handler: async ({ payload }) => {
    await checkoutOptInService.record(payload);
  },
});

/** A file's rows added as Not yet contacts (audience D3). */
export const importContactsJob = registerJob({
  ...importContactsSpec,
  handler: async ({ payload }) => {
    await contactImportService.run(payload.orgId, payload.importId);
  },
});

/** A first offer's day: up to 100 sends, then the next morning (audience D5). */
export const firstOfferJob = registerJob({
  ...firstOfferSpec,
  handler: async ({ payload }) => {
    await firstOfferService.run(payload.orgId, payload.runId);
  },
});
