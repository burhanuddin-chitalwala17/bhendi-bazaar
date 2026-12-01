/** Automations' worker registrations: its sinks and its forgetter. Only the worker imports this file. */
import "./automations.sinks";
import { registerForgetter } from "@server/shared/social-events/forget";
import { commentAutomation } from "./comment-automation.service";

registerForgetter({ name: "automations", forget: (_platform, platformUserId) => commentAutomation.forgetPerson(platformUserId) });
