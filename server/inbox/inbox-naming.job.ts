import { z } from "zod";
import { enqueueLater, type EnqueueTx } from "@server/shared/jobs/jobs.enqueue";
import type { JobSpec } from "@server/shared/jobs/jobs.types";

export const inboxNamingPayload = z.object({ orgId: z.string(), conversationId: z.string() });
export type InboxNamingPayload = z.infer<typeof inboxNamingPayload>;

/** A DM thread named from the person's profile (inbox-instagram Q16), off the message's path. Handler in inbox.jobs.ts. */
export const inboxNamingSpec: JobSpec<InboxNamingPayload> = {
  type: "inbox.name-person",
  schema: inboxNamingPayload,
  group: (payload) => payload.orgId,
  // A platform that did not answer is asked again for about an hour; past that, the next message after a day asks.
  retry: { limit: 6, delaySeconds: 600 },
};

const DAY_SECONDS = 24 * 60 * 60;

/** At most one lookup per thread a day, however many messages arrive meanwhile. */
export async function nameLater(tx: EnqueueTx, payload: InboxNamingPayload): Promise<void> {
  await enqueueLater(tx, inboxNamingSpec, payload, { afterSeconds: 0, onePerSeconds: DAY_SECONDS, slot: payload.conversationId });
}
