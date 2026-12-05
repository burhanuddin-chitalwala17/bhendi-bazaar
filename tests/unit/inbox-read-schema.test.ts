/** The inbox's read queries are parsed, never cast (Invariant 4; inbox-core unit 2). */
import { describe, expect, it } from "vitest";
import {
  inboxChangesQuerySchema,
  inboxListQuerySchema,
  inboxMarkReadSchema,
  queryOf,
} from "@/lib/validation/schemas/inbox-read.schema";

describe("inbox read queries", () => {
  it("a list names its tab, and a filter only from the closed set (R1, R4a)", () => {
    expect(inboxListQuerySchema.parse(queryOf("http://x/a?platform=whatsapp&filter=needs-you"))).toEqual({ platform: "whatsapp", filter: "needs-you" });
    expect(inboxListQuerySchema.safeParse({ filter: "unread" }).success).toBe(false);
    expect(inboxListQuerySchema.safeParse({ platform: "telegram" }).success).toBe(false);
    expect(inboxListQuerySchema.safeParse({ platform: "whatsapp", filter: "everything" }).success).toBe(false);
    expect(inboxListQuerySchema.safeParse({ platform: "whatsapp", orgId: "another" }).success).toBe(false);
    // Search is one page across the tab: a filter or cursor with it would be silently dropped.
    expect(inboxListQuerySchema.safeParse({ platform: "whatsapp", q: "zar" }).success).toBe(true);
    expect(inboxListQuerySchema.safeParse({ platform: "whatsapp", q: "zar", filter: "unread" }).success).toBe(false);
    expect(inboxListQuerySchema.safeParse({ platform: "whatsapp", q: "zar", cursor: "abc" }).success).toBe(false);
  });

  it("a change cursor is digits only and becomes a bigint (D11)", () => {
    expect(inboxChangesQuerySchema.parse({ after: "9007199254740993" }).after).toBe(BigInt("9007199254740993"));
    expect(inboxChangesQuerySchema.safeParse({ after: "-1" }).success).toBe(false);
    expect(inboxChangesQuerySchema.safeParse({ after: "1e9" }).success).toBe(false);
    expect(inboxChangesQuerySchema.safeParse({}).success).toBe(false);
    expect(inboxChangesQuerySchema.safeParse({ after: "9223372036854775808" }).success).toBe(false);
    // A thread's cursor travels with its thread, so a poll never replays a thread from its start.
    expect(inboxChangesQuerySchema.safeParse({ after: "1", conversationId: "c1" }).success).toBe(false);
    expect(inboxChangesQuerySchema.safeParse({ after: "1", messagesAfter: "1" }).success).toBe(false);
    expect(inboxChangesQuerySchema.safeParse({ after: "1", conversationId: "c1", messagesAfter: "0" }).success).toBe(true);
  });

  it("marking read carries what the member saw, and nothing else (Q3)", () => {
    expect(inboxMarkReadSchema.parse({ seenThrough: "2026-11-25T10:00:00.000Z" }).seenThrough).toEqual(new Date("2026-11-25T10:00:00.000Z"));
    expect(inboxMarkReadSchema.safeParse({ seenThrough: "soon" }).success).toBe(false);
    expect(inboxMarkReadSchema.safeParse({ seenThrough: "2026-11-25T10:00:00.000Z", unread: true }).success).toBe(false);
  });
});
