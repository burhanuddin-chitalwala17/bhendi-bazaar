import { FACT_KIND } from "@server/shared/social-events/facts";
import { registerSink } from "@server/shared/social-events/sinks";
import { audienceIntake } from "./audience-intake.service";

/**
 * Audience's sinks (consent-core D3, D4), registered when the worker imports `audience.jobs.ts`. After the
 * inbox (order 0): the confirming reply goes to the thread the inbox has just stored.
 */
const AFTER_INBOX = 10;

registerSink({ name: "audience.consent-keywords", kind: FACT_KIND.INBOUND_MESSAGE, order: AFTER_INBOX, handle: (facts) => audienceIntake.keywords(facts) });
registerSink({ name: "audience.contact-sync", kind: FACT_KIND.CONTACT_CHANGE, order: AFTER_INBOX, handle: (facts) => audienceIntake.contactChanges(facts) });
