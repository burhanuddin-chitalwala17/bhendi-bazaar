import { FACT_KIND } from "@server/shared/social-events/facts";
import { registerSink } from "@server/shared/social-events/sinks";
import { autoReplyService } from "./auto-reply.service";
import { commentAutomation } from "./comment-automation.service";

/** After the inbox (order 0), which stores the comment its private reply answers (A-D7). */
const AFTER_INBOX = 10;

registerSink({ name: "automations.comment", kind: FACT_KIND.COMMENT, order: AFTER_INBOX, handle: (facts) => commentAutomation.comments(facts) });
registerSink({ name: "automations.inbound-message", kind: FACT_KIND.INBOUND_MESSAGE, order: AFTER_INBOX, handle: (facts) => autoReplyService.messages(facts) });
