import { z } from "zod";
import { FACT_PLATFORMS } from "@server/shared/social-events/facts";
import { INBOX_FILTER, type InboxFilter } from "@server/inbox/inbox-view.types";

/** The inbox's reads (inbox-core unit 2), parsed from the query string; the org always comes from the path. */

const cursor = z.string().trim().min(1).max(200);
/** A change number: digits only, so it parses to a bigint without surprise. */
const INT8_MAX = BigInt("9223372036854775807");
const seq = z
  .string()
  .regex(/^\d{1,19}$/)
  .transform((value) => BigInt(value))
  .refine((value) => value <= INT8_MAX);

export const inboxListQuerySchema = z
  .strictObject({
    platform: z.enum(FACT_PLATFORMS),
    filter: z.enum(Object.values(INBOX_FILTER) as [InboxFilter, ...InboxFilter[]]).optional(),
    /** A name or handle prefix, or a phone's last four digits (R11). */
    q: z.string().trim().min(1).max(60).optional(),
    cursor: cursor.optional(),
  })
  // A search is one page across the whole tab (ux journey 4): a filter or a cursor with it would be ignored.
  .refine((query) => !query.q || (!query.filter && !query.cursor), { path: ["q"] });
export type InboxListQuery = z.infer<typeof inboxListQuerySchema>;

export const inboxThreadQuerySchema = z.strictObject({
  before: cursor.optional(),
});

export const inboxChangesQuerySchema = z
  .strictObject({
    after: seq,
    conversationId: z.string().trim().min(1).max(64).optional(),
    messagesAfter: seq.optional(),
  })
  // A thread's cursor comes with its thread, both or neither: without one the poll would replay the thread.
  .refine((query) => (query.conversationId === undefined) === (query.messagesAfter === undefined), { path: ["messagesAfter"] });

/** What the member's screen showed when it was opened: newer messages stay unread (Q3). */
export const inboxMarkReadSchema = z.strictObject({
  seenThrough: z.coerce.date(),
});
export type InboxMarkReadInput = z.input<typeof inboxMarkReadSchema>;

/** A query string as the object the schemas above parse. */
export const queryOf = (url: string) => Object.fromEntries(new URL(url).searchParams);
