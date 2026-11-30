import { registerRetainer } from "@server/shared/social-events/retention";
import { audienceService } from "./audience.service";
import "./audience.sinks";

/** Consent history past three years, deleted by the daily `social.retention` pass (consent-core D6). */
registerRetainer({ name: "audience.consent-history", run: (now) => audienceService.retention(now) });
