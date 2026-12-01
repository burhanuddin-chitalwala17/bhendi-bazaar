/** Automations' worker registrations: its sinks, the greeting job and its forgetter. Only the worker imports this file. */
import "./automations.sinks";
import { registerJob } from "@server/shared/jobs/jobs.registry";
import { registerForgetter } from "@server/shared/social-events/forget";
import { autoReplyGreetSpec, starterQuestionsSpec } from "./auto-reply.job";
import { autoReplyService } from "./auto-reply.service";
import { commentAutomation } from "./comment-automation.service";

registerForgetter({ name: "automations", forget: (_platform, platformUserId) => commentAutomation.forgetPerson(platformUserId) });

/** A greeting whose delay is out: sent unless a member answered first (enquiry-autoreplies D3). */
export const autoReplyGreetJob = registerJob({
  ...autoReplyGreetSpec,
  handler: async ({ payload }) => {
    await autoReplyService.greet(payload);
  },
});

/** The starter questions on the shop's profiles, as its settings now stand (enquiry-autoreplies D7). */
export const starterQuestionsJob = registerJob({
  ...starterQuestionsSpec,
  handler: async ({ jobId, payload }) => {
    const set = await autoReplyService.pushStarterQuestions(payload.orgId);
    console.log(`[jobs] automations.starter-questions ${jobId}: ${JSON.stringify({ set })}`);
  },
});
