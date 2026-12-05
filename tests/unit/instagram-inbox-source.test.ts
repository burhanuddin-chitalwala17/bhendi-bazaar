import { describe, expect, it } from "vitest";
import { createGraphClient, type GraphTransport } from "@server/channels/providers/meta/graph-client";
import { allowedMedia, instagramConversationSource, instagramWindow } from "@server/channels/instagram/inbox-source";
import { CONVERSATION_ACTION, REPLY_WINDOW, type OutgoingMessage } from "@server/channels/conversation-source.types";
import { MetaError } from "@server/channels/providers/meta/errors";
import { SOCIAL_ERROR } from "@server/channels/social/types";

/** social-selling/inbox-instagram unit 2: Instagram's `ConversationSource` (D3, D4; A2–A5). Nothing leaves: the transport is stubbed. */

const HOUR = 3_600_000;
const NOW = new Date("2026-11-30T12:00:00Z");
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR);

interface Seen {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown> | null;
  auth: string | null;
}

function harness(answer: (seen: Seen) => Response = () => Response.json({ recipient_id: "IGSID-1", message_id: "mid.out-1" })) {
  const seen: Seen[] = [];
  const transport: GraphTransport = async (url, init) => {
    const parsed = new URL(url);
    const call: Seen = {
      method: String(init.method),
      path: parsed.pathname,
      query: parsed.searchParams,
      body: typeof init.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null,
      auth: new Headers(init.headers).get("authorization"),
    };
    seen.push(call);
    return answer(call);
  };
  const source = instagramConversationSource({
    graph: createGraphClient({ transport, appSecret: () => "unused" }),
    accessFor: async (connectionId) => (connectionId === "conn-1" ? { token: "IGtoken-1", accountId: "1784" } : null),
  });
  return { seen, source };
}

const dm = (over: Partial<OutgoingMessage> = {}): OutgoingMessage => ({
  messageId: "row-1",
  conversation: { connectionId: "conn-1", kind: "DM", personKey: "IGSID-1", threadKey: "dm:IGSID-1", postRef: null },
  text: "Yes, size M is in stock.",
  imageUrl: null,
  window: REPLY_WINDOW.OPEN,
  privateReplyTo: null,
  ...over,
});

describe("Instagram's reply window (inbox-instagram D3; spec R3)", () => {
  it("is free for 24 hours after the buyer's last message (spec A3)", () => {
    const window = instagramWindow({ kind: "DM", lastInboundAt: ago(23), now: NOW });
    expect(window.state).toBe(REPLY_WINDOW.OPEN);
    expect(window.closesAt?.toISOString()).toBe(new Date(ago(23).getTime() + 24 * HOUR).toISOString());
  });

  it("allows only a person from 24 hours to day 7, then nothing (spec A3)", () => {
    const human = instagramWindow({ kind: "DM", lastInboundAt: ago(25), now: NOW });
    expect(human.state).toBe(REPLY_WINDOW.HUMAN_AGENT);
    expect(human.closesAt?.toISOString()).toBe(new Date(ago(25).getTime() + 7 * 24 * HOUR).toISOString());
    expect(instagramWindow({ kind: "DM", lastInboundAt: ago(7 * 24 + 1), now: NOW }).state).toBe(REPLY_WINDOW.SHUT);
  });

  it("is shut on a DM the buyer never wrote in, and open on a comment", () => {
    expect(instagramWindow({ kind: "DM", lastInboundAt: null, now: NOW }).state).toBe(REPLY_WINDOW.SHUT);
    expect(instagramWindow({ kind: "COMMENT", lastInboundAt: ago(24 * 30), now: NOW }).state).toBe(REPLY_WINDOW.OPEN);
  });
});

describe("Instagram's sends (inbox-instagram D3)", () => {
  it("sends a DM to the person from the shop's account, untagged inside 24 hours (spec A2)", async () => {
    const { seen, source } = harness();
    await expect(source.send(dm())).resolves.toEqual({ platformMessageId: "mid.out-1" });
    expect(seen).toHaveLength(1);
    expect(seen[0].method).toBe("POST");
    expect(seen[0].path).toBe("/v26.0/1784/messages");
    expect(seen[0].auth).toBe("Bearer IGtoken-1");
    expect(seen[0].body).toEqual({ recipient: { id: "IGSID-1" }, message: { text: "Yes, size M is in stock." } });
  });

  it("tags a reply from day 2 to day 7 as a person's (spec A3)", async () => {
    const { seen, source } = harness();
    await source.send(dm({ window: REPLY_WINDOW.HUMAN_AGENT }));
    expect(seen[0].body).toMatchObject({ messaging_type: "MESSAGE_TAG", tag: "HUMAN_AGENT" });
  });

  it("sends a picture as an image attachment", async () => {
    const { seen, source } = harness();
    await source.send(dm({ text: null, imageUrl: "https://media.example/kurta.jpg" }));
    expect(seen[0].body).toEqual({
      recipient: { id: "IGSID-1" },
      message: { attachment: { type: "image", payload: { url: "https://media.example/kurta.jpg" } } },
    });
  });

  it("answers a comment publicly under its top comment", async () => {
    const { seen, source } = harness(() => Response.json({ id: "reply-9" }));
    const sent = await source.send(
      dm({ conversation: { connectionId: "conn-1", kind: "COMMENT", personKey: "IGU-1", threadKey: "comment:178-top", postRef: "media-1" } }),
    );
    expect(sent).toEqual({ platformMessageId: "reply-9" });
    expect(seen[0].path).toBe("/v26.0/178-top/replies");
    expect(seen[0].body).toEqual({ message: "Yes, size M is in stock." });
  });

  it("refuses a picture under a comment without calling Instagram", async () => {
    const { seen, source } = harness();
    const send = source.send(
      dm({ imageUrl: "https://media.example/a.jpg", conversation: { connectionId: "conn-1", kind: "COMMENT", personKey: "IGU-1", threadKey: "comment:178-top", postRef: null } }),
    );
    await expect(send).rejects.toMatchObject({ code: SOCIAL_ERROR.REFUSED });
    expect(seen).toHaveLength(0);
  });

  it("sends a private reply to the comment, not to the person's id (spec A4)", async () => {
    const { seen, source } = harness();
    await source.send(dm({ privateReplyTo: "178-top", window: REPLY_WINDOW.SHUT }));
    expect(seen[0].path).toBe("/v26.0/1784/messages");
    expect(seen[0].body).toEqual({ recipient: { comment_id: "178-top" }, message: { text: "Yes, size M is in stock." } });
  });

  it("is a lost connection when the token is gone, before any call", async () => {
    const { seen, source } = harness();
    const send = source.send(dm({ conversation: { connectionId: "conn-gone", kind: "DM", personKey: "x", threadKey: "dm:x", postRef: null } }));
    await expect(send).rejects.toBeInstanceOf(MetaError);
    await expect(send).rejects.toMatchObject({ code: SOCIAL_ERROR.AUTH });
    expect(seen).toHaveLength(0);
  });

  it("a timed-out send is uncertain, never a plain failure", async () => {
    const { source } = harness(() => {
      throw new DOMException("timed out", "TimeoutError");
    });
    await expect(source.send(dm())).rejects.toMatchObject({ code: SOCIAL_ERROR.UNCERTAIN });
  });
});

describe("Hiding a comment (inbox-instagram D4; spec A5)", () => {
  it("hides and unhides through the comment's own node", async () => {
    const { seen, source } = harness(() => Response.json({ success: true }));
    await source.setCommentHidden!("conn-1", "178-c", true);
    await source.setCommentHidden!("conn-1", "178-c", false);
    expect(seen.map((s) => [s.method, s.path, s.query.get("hide")])).toEqual([
      ["POST", "/v26.0/178-c", "true"],
      ["POST", "/v26.0/178-c", "false"],
    ]);
  });

  it("declares hide, unhide and the private reply on a comment, nothing on a DM", () => {
    const { source } = harness();
    expect(source.actions("COMMENT")).toEqual([CONVERSATION_ACTION.HIDE_COMMENT, CONVERSATION_ACTION.UNHIDE_COMMENT, CONVERSATION_ACTION.PRIVATE_REPLY]);
    expect(source.actions("DM")).toEqual([]);
  });
});

describe("Seen and typing", () => {
  it("marks seen and types as sender actions to the person", async () => {
    const { seen, source } = harness(() => Response.json({ recipient_id: "IGSID-1" }));
    const ref = dm().conversation;
    await source.markRead(ref, "mid.in-1");
    await source.typing(ref);
    expect(seen.map((s) => s.body)).toEqual([
      { recipient: { id: "IGSID-1" }, sender_action: "mark_seen" },
      { recipient: { id: "IGSID-1" }, sender_action: "typing_on" },
    ]);
  });
});

describe("The private reply's 7 days (spec R4)", () => {
  it("closes seven days after the comment", () => {
    const { source } = harness();
    expect(source.privateReplyClosesAt!(ago(0)).toISOString()).toBe(new Date(NOW.getTime() + 7 * 24 * HOUR).toISOString());
  });
});

describe("Fetching a DM's file (inbox-core D7)", () => {
  const withFetch = (fetchFile: (url: URL) => Promise<Response>) => {
    const seen: string[] = [];
    const source = instagramConversationSource({
      graph: createGraphClient({ transport: async () => Response.json({}), appSecret: () => "unused" }),
      accessFor: async () => ({ token: "t", accountId: "1784" }),
      fetchFile: async (url) => {
        seen.push(url.toString());
        return fetchFile(url);
      },
    });
    return { seen, source };
  };

  it("fetches only https from Instagram's own CDN", () => {
    expect(allowedMedia("https://scontent.cdninstagram.com/v/a.jpg")).not.toBeNull();
    expect(allowedMedia("https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1")).not.toBeNull();
    expect(allowedMedia("http://scontent.cdninstagram.com/a.jpg")).toBeNull();
    expect(allowedMedia("https://evil-fbcdn.net/a.jpg")).toBeNull();
    expect(allowedMedia("https://fbcdn.net.evil.example/a.jpg")).toBeNull();
    expect(allowedMedia("https://169.254.169.254/latest/meta-data")).toBeNull();
  });

  it("refuses a foreign address without fetching it", async () => {
    const { seen, source } = withFetch(async () => new Response("x"));
    await expect(source.fetchMedia("conn-1", "https://internal.example/secret")).rejects.toMatchObject({ code: SOCIAL_ERROR.REFUSED });
    expect(seen).toHaveLength(0);
  });

  it("answers the bytes and type of an allowed file", async () => {
    const { source } = withFetch(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } }));
    const file = await source.fetchMedia("conn-1", "https://scontent.cdninstagram.com/a.jpg");
    expect([...file.bytes]).toEqual([1, 2, 3]);
    expect(file.mimeType).toBe("image/jpeg");
  });

  it("refuses a file over 25 MB, said or streamed", async () => {
    const big = 25 * 1024 * 1024 + 1;
    const said = withFetch(async () => new Response("x", { headers: { "content-length": String(big) } }));
    await expect(said.source.fetchMedia("conn-1", "https://scontent.cdninstagram.com/a.jpg")).rejects.toMatchObject({ code: SOCIAL_ERROR.REFUSED });
    const streamed = withFetch(async () => new Response(new Uint8Array(big)));
    await expect(streamed.source.fetchMedia("conn-1", "https://scontent.cdninstagram.com/a.jpg")).rejects.toMatchObject({ code: SOCIAL_ERROR.REFUSED });
  });
});

describe("A hide Instagram declined", () => {
  it("is a failure, never stored as done (spec A5)", async () => {
    const { source } = harness(() => Response.json({ success: false }));
    await expect(source.setCommentHidden!("conn-1", "178-c", true)).rejects.toThrow("unexpected shape");
  });
});

describe("Instagram's buttons and ice breakers (enquiry-autoreplies unit 3; D7, spec A5)", () => {
  it("sends a message's buttons as quick replies, labels cut to Instagram's 20 characters", async () => {
    const { seen, source } = harness();
    await source.send(dm({ text: "Hi! How can we help?", buttons: [{ payload: "AR:Q:COD", title: "Cash on delivery" }, { payload: "AR:TALK", title: "Talk to the shop right now please" }] }));
    expect(seen[0].body?.message).toEqual({
      text: "Hi! How can we help?",
      quick_replies: [
        { content_type: "text", title: "Cash on delivery", payload: "AR:Q:COD" },
        { content_type: "text", title: "Talk to the shop rig", payload: "AR:TALK" },
      ],
    });
  });

  it("a message without buttons carries no quick_replies field", async () => {
    const { seen, source } = harness();
    await source.send(dm({ buttons: [] }));
    expect(seen[0].body?.message).toEqual({ text: "Yes, size M is in stock." });
  });

  it("sets up to four ice breakers on the profile, and clears them when there are none", async () => {
    const { seen, source } = harness(() => Response.json({ result: "success" }));
    const five = ["COD", "RETURNS", "DELIVERY", "WHERE", "HOW_TO_ORDER"].map((id) => ({ payload: `AR:Q:${id}`, title: id }));
    await source.setStarterQuestions!("conn-1", five);
    expect(seen[0]).toMatchObject({ method: "POST", path: "/v26.0/1784/messenger_profile", auth: "Bearer IGtoken-1" });
    expect(seen[0].body).toEqual({
      platform: "instagram",
      ice_breakers: [{ locale: "default", call_to_actions: five.slice(0, 4).map(({ payload, title }) => ({ question: title, payload })) }],
    });
    await source.setStarterQuestions!("conn-1", []);
    expect(seen[1]).toMatchObject({ method: "DELETE", path: "/v26.0/1784/messenger_profile" });
    expect(seen[1].body).toEqual({ platform: "instagram", fields: ["ice_breakers"] });
  });

  it("a lost token sets nothing", async () => {
    const { seen, source } = harness();
    await expect(source.setStarterQuestions!("conn-gone", [])).rejects.toMatchObject({ code: SOCIAL_ERROR.AUTH });
    expect(seen).toHaveLength(0);
  });
});
