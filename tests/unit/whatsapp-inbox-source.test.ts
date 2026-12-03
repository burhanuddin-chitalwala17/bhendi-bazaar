/** WhatsApp's `ConversationSource` (social-selling inbox-whatsapp unit 2): the window, and what goes to Meta. */
import { describe, expect, it } from "vitest";
import { chatBody } from "@server/channels/providers/meta/whatsapp-messages";
import { chatMessageOf, whatsappConversationSource, whatsappWindow } from "@server/channels/whatsapp/inbox-source";
import type { OutgoingMessage } from "@server/channels/conversation-source.types";

const HOUR = 3_600_000;
const now = new Date("2026-12-04T10:00:00Z");

const message = (over: Partial<OutgoingMessage> = {}): OutgoingMessage => ({
  messageId: "row-1",
  conversation: { connectionId: "c1", kind: "DM", personKey: "+919800000001", threadKey: "dm:+919800000001", postRef: null },
  text: "Yes, in size M",
  imageUrl: null,
  window: "open",
  privateReplyTo: null,
  ...over,
});

function fakeMessages() {
  const calls: Array<{ phoneId: string; body: Record<string, unknown> }> = [];
  const reads: string[] = [];
  return {
    calls,
    reads,
    messages: {
      send: async (_t: string, phoneId: string, m: Parameters<typeof chatBody>[0]) => (calls.push({ phoneId, body: chatBody(m) }), { platformMessageId: "wamid.1" }),
      markRead: async (_t: string, _p: string, id: string) => void reads.push(id),
      sendTemplate: async () => ({ platformMessageId: "never" }),
    },
  };
}

describe("WhatsApp's reply window (spec R3)", () => {
  it("is free for 24 hours after the buyer's last message, then template only (spec A3)", () => {
    expect(whatsappWindow({ kind: "DM", lastInboundAt: new Date(now.getTime() - 23 * HOUR), now }).state).toBe("open");
    expect(whatsappWindow({ kind: "DM", lastInboundAt: new Date(now.getTime() - 24 * HOUR), now }).state).toBe("template_only");
    expect(whatsappWindow({ kind: "DM", lastInboundAt: null, now }).state).toBe("template_only");
  });

  it("offers Send template on a chat, nothing on any other kind", () => {
    const source = whatsappConversationSource({ messages: fakeMessages().messages, accountFor: async () => null });
    expect(source.actions("DM")).toEqual(["send_template"]);
    expect(source.actions("COMMENT")).toEqual([]);
  });
});

describe("a reply to WhatsApp (spec A2)", () => {
  it("goes from the shop's number to the buyer's digits, carrying our row id back on its statuses", async () => {
    const fake = fakeMessages();
    const source = whatsappConversationSource({ messages: fake.messages, accountFor: async () => ({ token: "t", phoneId: "PH1" }) });
    expect(await source.send(message())).toEqual({ platformMessageId: "wamid.1" });
    expect(fake.calls[0]).toEqual({
      phoneId: "PH1",
      body: expect.objectContaining({ to: "919800000001", type: "text", text: { body: "Yes, in size M", preview_url: true }, biz_opaque_callback_data: "row-1" }),
    });
  });

  it("addresses a buyer known only by their WhatsApp id as the recipient", async () => {
    const fake = fakeMessages();
    const source = whatsappConversationSource({ messages: fake.messages, accountFor: async () => ({ token: "t", phoneId: "PH1" }) });
    await source.send(message({ conversation: { connectionId: "c1", kind: "DM", personKey: "IN.bsuid.1", threadKey: "dm:IN.bsuid.1", postRef: null } }));
    expect(fake.calls[0].body).toMatchObject({ recipient: "IN.bsuid.1" });
    expect(fake.calls[0].body).not.toHaveProperty("to");
  });

  it("sends a picture with its caption, and at most three buttons cut to twenty characters", () => {
    expect(chatBody({ to: { phone: "91" }, text: "Here", imageUrl: "https://cdn.example/a.jpg", buttons: [], callbackRef: "r" })).toMatchObject({
      type: "image",
      image: { link: "https://cdn.example/a.jpg", caption: "Here" },
    });
    const buttons = ["One", "Two", "Three", "Four"].map((t) => ({ payload: t, title: `${t} is a much longer label` }));
    const out = chatMessageOf(message({ buttons }));
    expect(out.buttons).toHaveLength(3);
    expect(out.buttons[0]).toEqual({ id: "One", title: "One is a much longer" });
  });

  it("refuses without calling when the connection has no token", async () => {
    const fake = fakeMessages();
    const source = whatsappConversationSource({ messages: fake.messages, accountFor: async () => null });
    await expect(source.send(message())).rejects.toMatchObject({ code: "auth" });
    expect(fake.calls).toHaveLength(0);
  });

  it("marks the buyer's message read", async () => {
    const fake = fakeMessages();
    const source = whatsappConversationSource({ messages: fake.messages, accountFor: async () => ({ token: "t", phoneId: "PH1" }) });
    await source.markRead(message().conversation, "wamid.in");
    expect(fake.reads).toEqual(["wamid.in"]);
  });
});
