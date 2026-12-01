/** Automations' web registrations: the after-schedule hook (D2). The schedule route imports this file. */
import { registerAfterSchedule } from "@server/social/after-schedule";
import { commentRuleService } from "./comment-rule.service";

registerAfterSchedule({ name: "automations.comment-rule", prepare: (post) => commentRuleService.onScheduled(post) });
