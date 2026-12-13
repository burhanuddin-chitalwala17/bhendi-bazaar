import { z } from "zod";
import { FACT_PLATFORMS } from "@server/shared/social-events/facts";
import type { JobSpec } from "@server/shared/jobs/jobs.types";

export const autoReplyGreetPayload = z.object({
  orgId: z.string(),
  conversationId: z.string(),
  platform: z.enum(FACT_PLATFORMS),
  /** The buyer's first message: the greeting's send key, and how the job re-reads the chat. */
  messageId: z.string(),
  /** The pending row's due time, ISO: a job finds only the greeting it was enqueued for. */
  dueAt: z.string(),
  /** Chosen from the buyer's message when it arrived, so the job carries no message text (Q10). */
  language: z.enum(["en", "hi"]),
});
export type AutoReplyGreetPayload = z.infer<typeof autoReplyGreetPayload>;

/** The greeting, sent once its delay is out (enquiry-autoreplies D3). Its handler is in `automations.jobs.ts`. */
export const autoReplyGreetSpec: JobSpec<AutoReplyGreetPayload> = {
  type: "automations.greet",
  schema: autoReplyGreetPayload,
  group: (payload) => payload.orgId,
};

export const starterQuestionsPayload = z.object({ orgId: z.string() });
export type StarterQuestionsPayload = z.infer<typeof starterQuestionsPayload>;

/**
 * The shop's starter questions set on its profiles (enquiry-autoreplies D7). The job reads the settings when it
 * runs, so a run after a newer save sets the newer list. Its handler is in `automations.jobs.ts`.
 */
export const starterQuestionsSpec: JobSpec<StarterQuestionsPayload> = {
  type: "automations.starter-questions",
  schema: starterQuestionsPayload,
  group: (payload) => payload.orgId,
};
