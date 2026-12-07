import { describe, expect, it, vi } from "vitest";
import { createGraphClient, type GraphTransport } from "@server/channels/providers/meta/graph-client";
import { instagramMessaging, type ReadConversation } from "@server/channels/providers/meta/instagram-messaging";
import { splitWebhook } from "@server/channels/providers/meta/webhook-split";
import { translateEvent } from "@server/channels/providers/meta/translate";
import { recoveredEvents } from "@server/channels/instagram/recovered-events";
import { instagramConversationSource } from "@server/channels/instagram/inbox-source";
import { REPLY_WINDOW, type OutgoingMessage } from "@server/channels/conversation-source.types";
import { SOCIAL_ERROR } from "@server/channels/social/types";
import { META_LIMITS } from "@server/channels/providers/meta/meta-limits";
import { RECONCILE_MAX_PAGES } from "@server/channels/instagram-reconcile.service";
import { FACT_KIND, MESSAGE_KIND } from "@server/shared/social-events/facts";

/** social-selling/inbox-instagram unit 3: the conversations re-read (D5, A6) and message access off (D6). Nothing leaves. */

const ACCOUNT = "17841400000000001";
const BUYER = "IGSID-1";
const AT = "2026-11-30T10:00:00+0000";
const EPOCH = new Date(0);

const read = (id: string, over: Partial<ReadConversation["messages"][number]> = {}): ReadConversation["messages"][number] => ({
  id,
  created_time: AT,
  from: { id: BUYER },
  to: { data: [{ id: ACCOUNT }] },
  message: "price?",
  ...over,
});
const conversation = (messages: ReadConversation["messages"]): ReadConversation => ({ id: "conv-1", updatedAt: new Date(AT), messages });

function factsOf(event: ReturnType<typeof recoveredEvents>[number]) {
  return translateEvent({ key: event.dedupeKey, connectionId: "conn-1", product: "instagram", field: event.field, occurredAt: event.occurredAt, payload: event.payload });
}

describe("a message the re-read found (inbox-instagram D5)", () => {
  it("is keyed exactly as the webhook keys the same message, so it is stored once (spec A6)", () => {
    const [recovered] = recoveredEvents(ACCOUNT, [conversation([read("aWdfZAG1-1")])], EPOCH);
    const webhook = splitWebhook(
      "instagram",
      { object: "instagram", entry: [{ id: ACCOUNT, messaging: [{ sender: { id: BUYER }, recipient: { id: ACCOUNT }, timestamp: 1, message: { mid: "aWdfZAG1-1", text: "price?" } }] }] },
      new Date(),
    );
    expect(webhook?.[0].dedupeKey).toBe(recovered.dedupeKey);
    expect(webhook?.[0].field).toBe(recovered.field);
  });

  // Real format: the same message is `ig_dm_item:1:IGMessageID:…` by webhook, `new_ig_dm_item:1:…` by re-read.
  const WEBHOOK_MID =
    "aWdfZAG1faXRlbToxOklHTWVzc2FnZAUlEOjE3ODQxNDAwMDAwMDAwMDAxOjM0MDI4MjM2Njg0MTcxMDMwMDk0OTEyODEyNDU2MDEyNTMyMTozMTQxODEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MAZDZD";
  const REREAD_ID =
    "bmV3X2lnX2RtX2l0ZAW06MTpJR01lc3NhZA2VJRDoxNzg0MTQwMDAwMDAwMDAwMTozNDAyODIzNjY4NDE3MTAzMDA5NDkxMjgxMjQ1NjAxMjUzMjE6MzE0MTgxMjM0NTY3ODkwMTIzNDU2Nzg5MDEyMzQ1Njc4OTAZD";

  it("names a message by the webhook's id when the re-read answers Instagram's other id for it, so it is stored once", () => {
    const [recovered] = recoveredEvents(ACCOUNT, [conversation([read(REREAD_ID)])], EPOCH);
    const webhook = splitWebhook(
      "instagram",
      { object: "instagram", entry: [{ id: ACCOUNT, messaging: [{ sender: { id: BUYER }, recipient: { id: ACCOUNT }, timestamp: 1, message: { mid: WEBHOOK_MID, text: "price?" } }] }] },
      new Date(),
    );
    expect(recovered.dedupeKey).toBe(webhook?.[0].dedupeKey);
    const [fact] = factsOf(recovered);
    expect(fact).toMatchObject({ messageId: WEBHOOK_MID });
  });

  it("names the shop's own message by the webhook's id too, so its echo finds the row we sent", () => {
    const [recovered] = recoveredEvents(ACCOUNT, [conversation([read(REREAD_ID, { from: { id: ACCOUNT }, to: { data: [{ id: BUYER }] } })])], EPOCH);
    expect(recovered.payload.message).toMatchObject({ mid: WEBHOOK_MID, is_echo: true });
    expect(factsOf(recovered)[0]).toMatchObject({ messageId: WEBHOOK_MID });
  });

  it("keeps an id it cannot read as Instagram's as it came", () => {
    for (const id of ["m1", "bmV3X2lnX2RtX2l0!!", WEBHOOK_MID]) {
      expect(recoveredEvents(ACCOUNT, [conversation([read(id)])], EPOCH)[0].payload.message).toMatchObject({ mid: id });
    }
  });

  it("becomes the same facts a webhook would: a DM in, the shop's own as an echo, a story reply with its story, a mention (spec A6)", () => {
    const events = recoveredEvents(ACCOUNT, [
      conversation([
        read("m1"),
        read("m2", { from: { id: ACCOUNT }, to: { data: [{ id: BUYER }] }, message: "₹1,200" }),
        read("m3", { message: "this one?", story: { reply_to: { id: "S-1", link: "https://cdn.example/story.jpg" } } }),
        read("m4", { message: undefined, story: { mention: { id: "S-2", link: "https://cdn.example/mention.jpg" } } }),
        read("m5", { message: undefined, attachments: { data: [{ image_data: { url: "https://cdn.example/a.jpg" } }] } }),
      ]),
    ], EPOCH);
    const facts = events.flatMap(factsOf);
    expect(facts.map((f) => [f.kind, "personKey" in f ? f.personKey : null, "messageId" in f ? f.messageId : null])).toEqual([
      [FACT_KIND.INBOUND_MESSAGE, BUYER, "m1"],
      [FACT_KIND.OUTBOUND_ECHO, BUYER, "m2"],
      [FACT_KIND.INBOUND_MESSAGE, BUYER, "m3"],
      [FACT_KIND.INBOUND_MESSAGE, BUYER, "m4"],
      [FACT_KIND.INBOUND_MESSAGE, BUYER, "m5"],
    ]);
    expect(facts.map((f) => ("messageKind" in f ? f.messageKind : null))).toEqual([MESSAGE_KIND.TEXT, MESSAGE_KIND.TEXT, MESSAGE_KIND.STORY_REPLY, MESSAGE_KIND.STORY_MENTION, MESSAGE_KIND.IMAGE]);
    expect(facts[2]).toMatchObject({ storyRef: "S-1", attachments: [{ ref: "https://cdn.example/story.jpg" }] });
    expect(events[0].occurredAt.toISOString()).toBe("2026-11-30T10:00:00.000Z");
  });

  it("skips a message with no time or no recipient rather than storing a guess", () => {
    expect(recoveredEvents(ACCOUNT, [conversation([read("m1", { created_time: "not a time" }), read("m2", { to: { data: [] } })])], EPOCH)).toEqual([]);
  });

  it("leaves out the older messages of a conversation that moved: only those written since the cursor are new", () => {
    const events = recoveredEvents(ACCOUNT, [conversation([read("new", { created_time: "2026-11-30T10:05:00+0000" }), read("old")])], new Date("2026-11-30T10:01:00Z"));
    expect(events.map((e) => (e.payload.message as { mid: string }).mid)).toEqual(["new"]);
  });

  it("shows a shared post as a share, and a message with nothing it can read as unsupported, never an empty bubble", () => {
    const facts = recoveredEvents(
      ACCOUNT,
      [conversation([read("s1", { message: undefined, shares: { data: [{ link: "https://www.instagram.com/p/X/" }] } }), read("e1", { message: undefined })])],
      EPOCH,
    ).flatMap(factsOf);
    expect(facts.map((f) => ("messageKind" in f ? f.messageKind : null))).toEqual([MESSAGE_KIND.SHARE, MESSAGE_KIND.UNSUPPORTED]);
    expect(facts[0]).toMatchObject({ attachments: [{ ref: "https://www.instagram.com/p/X/" }] });
  });
});

describe("the conversations read (inbox-instagram D5)", () => {
  it("asks Instagram's Conversations API with the messages expanded, and pages by cursor", async () => {
    const urls: URL[] = [];
    const transport: GraphTransport = async (url) => {
      urls.push(new URL(url));
      return Response.json({
        data: [{ id: "c1", updated_time: AT, messages: { data: [read("m1")] } }],
        paging: { cursors: { after: "CUR-2" }, next: "https://graph.facebook.com/next" },
      });
    };
    const messaging = instagramMessaging(createGraphClient({ transport, appSecret: () => "unused" }));
    const page = await messaging.conversations({ token: "IGtoken", accountId: "1784" }, "CUR-1", "conn-1");
    expect(urls[0].pathname).toMatch(/\/1784\/conversations$/);
    expect(urls[0].searchParams.get("platform")).toBe("instagram");
    expect(urls[0].searchParams.get("after")).toBe("CUR-1");
    expect(urls[0].searchParams.get("fields")).toContain("messages.limit(10){id,created_time,from,to,message,attachments,shares,story");
    expect(page).toMatchObject({ after: "CUR-2", conversations: [{ id: "c1", messages: [{ id: "m1" }] }] });
  });

  it("asks small pages, which Instagram answers inside the Graph client's ten seconds, and a run still reads 250 conversations", async () => {
    const urls: URL[] = [];
    const transport: GraphTransport = async (url) => {
      urls.push(new URL(url));
      return Response.json({ data: [] });
    };
    await instagramMessaging(createGraphClient({ transport, appSecret: () => "unused" })).conversations({ token: "IGtoken", accountId: "1784" }, null, "conn-1");
    expect(urls[0].searchParams.get("limit")).toBe("3");
    const perPage = META_LIMITS.instagramConversationsPerPage.value;
    expect(RECONCILE_MAX_PAGES * perPage).toBeGreaterThanOrEqual(250);
    expect((RECONCILE_MAX_PAGES - 1) * perPage).toBeLessThan(250);
  });

  it("answers no cursor on the last page", async () => {
    const transport: GraphTransport = async () => Response.json({ data: [], paging: { cursors: { after: "CUR-9" } } });
    const messaging = instagramMessaging(createGraphClient({ transport, appSecret: () => "unused" }));
    expect(await messaging.conversations({ token: "IGtoken", accountId: "1784" }, null, "conn-1")).toEqual({ conversations: [], after: null });
  });
});

describe("message access off (inbox-instagram D6; spec R8)", () => {
  const refused: GraphTransport = async () => Response.json({ error: { code: 10, message: "not allowed" } }, { status: 400 });
  const source = (messagesRefused: (id: string) => Promise<unknown>) =>
    instagramConversationSource({
      graph: createGraphClient({ transport: refused, appSecret: () => "unused" }),
      accessFor: async () => ({ token: "IGtoken", accountId: "1784" }),
      messagesRefused,
    });
  const message = (kind: "DM" | "COMMENT", privateReplyTo: string | null = null): OutgoingMessage => ({
    messageId: "row-1",
    conversation: { connectionId: "conn-1", kind, personKey: BUYER, threadKey: kind === "DM" ? `dm:${BUYER}` : "comment:C1", postRef: null },
    text: "hello",
    imageUrl: null,
    window: REPLY_WINDOW.OPEN,
    privateReplyTo,
  });

  it("a DM Meta refuses for permission marks the connection's message access off, and the send still fails", async () => {
    const marked = vi.fn(async () => 1);
    await expect(source(marked).send(message("DM"))).rejects.toMatchObject({ code: SOCIAL_ERROR.PERMISSION });
    expect(marked).toHaveBeenCalledWith("conn-1");
  });

  it("so does a private reply, which is a DM", async () => {
    const marked = vi.fn(async () => 1);
    await expect(source(marked).send(message("COMMENT", "C1"))).rejects.toMatchObject({ code: SOCIAL_ERROR.PERMISSION });
    expect(marked).toHaveBeenCalledWith("conn-1");
  });

  it("a mark that fails leaves the send's own refusal to answer", async () => {
    const failing = vi.fn(() => {
      throw new Error("db down");
    });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(source(failing).send(message("DM"))).rejects.toMatchObject({ code: SOCIAL_ERROR.PERMISSION });
    quiet.mockRestore();
  });

  it("a public comment reply refused says nothing about message access", async () => {
    const marked = vi.fn(async () => 1);
    await expect(source(marked).send(message("COMMENT"))).rejects.toMatchObject({ code: SOCIAL_ERROR.PERMISSION });
    expect(marked).not.toHaveBeenCalled();
  });
});

describe("the person's profile (inbox-instagram Q16)", () => {
  it("asks Instagram's user profile on Unified login for the name and handle only, and answers them", async () => {
    const urls: URL[] = [];
    const transport: GraphTransport = async (url) => {
      urls.push(new URL(url));
      return Response.json({ name: "Peter Chang", username: "peter_chang_live", id: BUYER });
    };
    const source = instagramConversationSource({
      graph: createGraphClient({ transport, appSecret: () => "unused" }),
      accessFor: async () => ({ token: "IGtoken", accountId: "1784" }),
    });
    expect(await source.personProfile?.("conn-1", BUYER)).toEqual({ name: "Peter Chang", handle: "peter_chang_live" });
    expect(urls[0].hostname).toBe("graph.facebook.com");
    expect(urls[0].pathname).toMatch(new RegExp(`/${BUYER}$`));
    expect(urls[0].searchParams.get("fields")).toBe("name,username");
  });

  it("a profile with neither answers nulls, and a refusal is Meta's error for the port to read", async () => {
    const empty = instagramConversationSource({
      graph: createGraphClient({ transport: async () => Response.json({ id: BUYER }), appSecret: () => "unused" }),
      accessFor: async () => ({ token: "IGtoken", accountId: "1784" }),
    });
    expect(await empty.personProfile?.("conn-1", BUYER)).toEqual({ name: null, handle: null });
    const refused = instagramConversationSource({
      graph: createGraphClient({ transport: async () => Response.json({ error: { code: 10, message: "no consent" } }, { status: 400 }), appSecret: () => "unused" }),
      accessFor: async () => ({ token: "IGtoken", accountId: "1784" }),
    });
    await expect(refused.personProfile?.("conn-1", BUYER)).rejects.toMatchObject({ code: SOCIAL_ERROR.PERMISSION });
  });
});
