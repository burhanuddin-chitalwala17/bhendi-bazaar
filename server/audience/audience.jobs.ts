import { registerJob } from "@server/shared/jobs";
import { checkoutOptInSpec } from "@server/shared/jobs/checkout-opt-in.job";
import { registerRetainer } from "@server/shared/social-events/retention";
import { audienceService } from "./audience.service";
import { checkoutOptInService } from "./checkout-opt-in.service";
import "./audience.sinks";

/** Consent history past three years, deleted by the daily `social.retention` pass (consent-core D6). */
registerRetainer({ name: "audience.consent-history", run: (now) => audienceService.retention(now) });

/** A ticked checkout box on a paid order (audience D1, Q8); a replay changes nothing. */
export const checkoutOptInJob = registerJob({
  ...checkoutOptInSpec,
  handler: async ({ payload }) => {
    await checkoutOptInService.record(payload);
  },
});
