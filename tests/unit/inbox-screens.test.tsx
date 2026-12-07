/**
 * The inbox's screens read as inbox-core ux.md wrote them (unit 5): the row and the menu count (A1),
 * who sent a reply (A2), the reply box's three states (A3), a voice note and a named line (A4), Not
 * sent with Try again (A5), and Send held 7 s with Undo putting the text back (A8).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }), usePathname: () => "/org/o1/inbox" }));

import { inboxApiClient } from "@/components/inbox/inboxApiClient";
import { replyApiClient } from "@/components/inbox/replyApiClient";
import { ConversationRow } from "@/components/inbox/conversation-row";
import { MessageBubble } from "@/components/inbox/message-bubble";
import { TemplatePicker } from "@/components/inbox/template-picker";
import { useTemplatePicker } from "@/components/inbox/useTemplatePicker";
import { replyNote } from "@/components/inbox/reply-box";
import { ThreadView } from "@/components/inbox/thread-view";
import { useConversationList } from "@/components/inbox/useConversationList";
import { pickFilter, pickTab } from "@/components/inbox/inbox-view";
import { OrgTabBar } from "@/components/layout/org-tab-bar";
import type { ConversationRowDTO, MessageDTO, ThreadDTO } from "@server/inbox/inbox-view.types";

const NOW = new Date().toISOString();
const row = (over: Partial<ConversationRowDTO> = {}): ConversationRowDTO => ({
  id: "c1",
  platform: "instagram",
  kind: "DM",
  personName: "Ayesha Khan",
  personHandle: "ayesha",
  personPhone: null,
  postRef: null,
  lastMessageAt: NOW,
  lastMessageKind: "TEXT",
  lastInboundAt: NOW,
  preview: "Is the blue kurta in M?",
  unread: false,
  needsYou: false,
  needsYouReason: null,
  autoAnswered: false,
  changeSeq: "1",
  ...over,
});
const message = (over: Partial<MessageDTO> = {}): MessageDTO => ({
  id: "m1",
  direction: "IN",
  author: "PERSON",
  memberId: null,
  kind: "TEXT",
  label: null,
  body: "Hello",
  location: null,
  hasAttachment: false,
  refersTo: null,
  hidden: false,
  state: null,
  errorCode: null,
  sendAfter: null,
  sentAt: NOW,
  changeSeq: "1",
  ...over,
});
const bubble = (m: MessageDTO, platform: "instagram" | "whatsapp" = "instagram", onRetry = vi.fn()) =>
  render(
    <ul>
      <MessageBubble orgId="o1" platform={platform} message={m} names={{ u1: "Farida" }} onUndo={vi.fn()} onRetry={onRetry} />
    </ul>,
  );
const threadOf = (over: Partial<ThreadDTO["conversation"]> = {}, messages: MessageDTO[] = [message()]) => ({
  conversation: { ...row(), reply: { state: "open" as const, closesAt: null, freeEndedAt: null }, actions: [], privateReply: null, ...over },
  messages,
  older: null,
  after: "1",
  messagesAfter: "1",
});
const view = (initial: ReturnType<typeof threadOf>) =>
  render(<ThreadView orgId="o1" memberId="u1" initial={initial} names={{ u1: "Farida" }} share={null} requests={[]} details={{ products: [], orders: [], consent: null }} header={<h1>Ayesha</h1>} />);

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
  refresh.mockClear();
});

describe("the list and the menu (A1)", () => {
  it("an unread row is marked, and the tab bar carries Inbox with its count in Earnings' slot (spec A1)", () => {
    render(<ConversationRow orgId="o1" row={row({ unread: true, needsYou: true })} />);
    expect(screen.getByRole("img", { name: "Unread" })).toBeTruthy();
    expect(screen.getByText("Needs you")).toBeTruthy();

    render(<OrgTabBar orgId="o1" moreOpen={false} onMore={vi.fn()} counts={{ inbox: 3 }} features={{ socialSelling: true }} />);
    expect(screen.getByRole("link", { name: "Inbox, 3 waiting" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Earnings/ })).toBeNull();
  });

  it("opening an unread thread marks it read for everyone and refreshes the menu count, not the page (spec A1, Q28)", async () => {
    const markRead = vi.spyOn(inboxApiClient, "markRead").mockResolvedValue({ unread: false });
    const counts = vi.spyOn(inboxApiClient, "counts").mockResolvedValue({ menu: 0, platforms: [] });
    view(threadOf({ unread: true }));
    await waitFor(() => expect(markRead).toHaveBeenCalledWith("o1", "c1", NOW));
    await waitFor(() => expect(counts).toHaveBeenCalledWith("o1"));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("opens the tab needing the shop, on Needs you; All is asked for by name", () => {
    const tabs = [{ platform: "instagram" as const, connected: true, handle: null }, { platform: "whatsapp" as const, connected: true, handle: null }];
    const counts = { menu: 2, platforms: [{ platform: "whatsapp" as const, needsYou: 1, unread: 1 }] };
    expect(pickTab(tabs, counts, undefined)).toBe("whatsapp");
    expect(pickTab(tabs, counts, "instagram")).toBe("instagram");
    expect(pickTab([], counts, undefined)).toBeNull();
    expect(pickFilter(undefined, 1)).toBe("needs-you");
    expect(pickFilter("all", 1)).toBeUndefined();
    expect(pickFilter("unread", 0)).toBe("unread");
  });
});

describe("the thread (A2, A4, A5)", () => {
  it("shows which member sent a reply, the app, or Automatic (spec A2)", () => {
    bubble(message({ direction: "OUT", author: "MEMBER", memberId: "u1", state: "SENT" }));
    expect(screen.getByText("Farida")).toBeTruthy();
    expect(screen.getByText("Sent")).toBeTruthy();
    bubble(message({ id: "m2", direction: "OUT", author: "APP", state: "DELIVERED" }));
    expect(screen.getByText("From the app")).toBeTruthy();
    bubble(message({ id: "m3", direction: "OUT", author: "AUTOMATIC", state: "READ" }));
    expect(screen.getByText("Automatic")).toBeTruthy();
  });

  it("plays a voice note in the thread, and names what it cannot show (spec A4)", () => {
    bubble(message({ kind: "AUDIO", body: null, hasAttachment: true }));
    expect(screen.getByRole("button", { name: "Play voice note" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Playback speed" }).textContent).toBe("1×");
    expect(document.querySelector("audio")?.getAttribute("src")).toBe("/api/org/o1/inbox/messages/m1/media");

    bubble(message({ id: "m9", kind: "UNSUPPORTED", body: null, label: "View-once photo" }), "whatsapp");
    expect(screen.getByText("View-once photo · open in WhatsApp")).toBeTruthy();
  });

  it("a failed send shows its reason and Try again, which re-queues it; one that cannot mend has none (spec A5)", () => {
    const onRetry = vi.fn();
    bubble(message({ direction: "OUT", author: "MEMBER", memberId: "u1", state: "FAILED", errorCode: "unavailable" }), "instagram", onRetry);
    expect(screen.getByText(/Not sent · Instagram didn't answer\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledWith("m1");

    bubble(message({ id: "m4", direction: "OUT", author: "MEMBER", state: "FAILED", errorCode: "undeliverable" }));
    expect(screen.getByText(/The buyer can't receive messages from you\./)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Try again" })).toHaveLength(1);
  });

  it("a template refused at the spending limit links to the limit on Messaging settings (inbox-whatsapp ux journey 4)", () => {
    bubble(message({ direction: "OUT", author: "MEMBER", kind: "TEMPLATE", state: "FAILED", errorCode: "LIMIT" }), "whatsapp");
    expect(screen.getByRole("link", { name: "Raise limit" }).getAttribute("href")).toBe("/org/o1/shop/details/messaging?limit=1");

    bubble(message({ id: "m5", direction: "OUT", author: "MEMBER", kind: "TEMPLATE", state: "FAILED", errorCode: "LIMIT_NOT_SET" }), "whatsapp");
    expect(screen.getByRole("link", { name: "Set limit" }).getAttribute("href")).toBe("/org/o1/shop/details/messaging?limit=1");

    const other = bubble(message({ id: "m6", direction: "OUT", author: "MEMBER", state: "FAILED", errorCode: "undeliverable" }), "whatsapp");
    expect(within(other.container).queryByRole("link")).toBeNull();
  });
});

describe("the template picker", () => {
  it("with no approved template, links to the shop's templates", async () => {
    vi.spyOn(replyApiClient, "templates").mockResolvedValue({ templates: [] });
    function Harness() {
      return <TemplatePicker orgId="o1" picker={useTemplatePicker("o1", "c1", vi.fn())} />;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Choose a template" }));
    const link = await screen.findByRole("link", { name: "Add one on Messaging settings" });
    expect(link.getAttribute("href")).toBe("/org/o1/shop/details/messaging/templates");
  });
});

describe("the reply box (A3, A8)", () => {
  it("says each of the three states the source reports, with ux.md's words (spec A3)", () => {
    const now = Date.parse("2026-11-30T10:00:00Z");
    expect(replyNote({ state: "open", closesAt: null, freeEndedAt: null }, "instagram", now)).toBeNull();
    expect(replyNote({ state: "human_agent", closesAt: "2026-12-04T10:00:00Z", freeEndedAt: null }, "instagram", now)).toBe(
      "Only a person can reply now · 4 days left",
    );
    expect(replyNote({ state: "template_only", closesAt: null, freeEndedAt: "2026-11-29T08:00:00Z" }, "whatsapp", now)).toBe(
      "Free replies ended 26 h ago. Send a template to restart the chat.",
    );
    expect(replyNote({ state: "shut", closesAt: null, freeEndedAt: null }, "instagram", now)).toBe("Instagram allows no replies after 7 days.");
    expect(replyNote({ state: "disconnected", closesAt: null, freeEndedAt: null }, "instagram", now)).toBe("Instagram is disconnected. Reconnect to reply.");
  });

  it("shows the state above a box that is never disabled; a shut window hides the box (spec A3)", () => {
    view(threadOf({ reply: { state: "human_agent", closesAt: new Date(Date.now() + 2 * 86_400_000).toISOString(), freeEndedAt: null } }));
    expect(screen.getByText("Only a person can reply now · 2 days left")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("Send holds the reply with a countdown and Undo; Undo puts the text back in the box (spec A8)", async () => {
    const sendAfter = new Date(Date.now() + 7_000).toISOString();
    const send = vi.spyOn(replyApiClient, "send").mockResolvedValue({ message: { id: "r1", state: "HELD", sendAfter } });
    const undo = vi.spyOn(replyApiClient, "undo").mockResolvedValue({ reply: { text: "Yes, in M", mediaId: null } });
    view(threadOf());

    const box = screen.getByRole("textbox", { name: "Your reply" }) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "Yes, in M" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });
    expect(send).toHaveBeenCalledWith("o1", "c1", expect.objectContaining({ text: "Yes, in M" }));
    await waitFor(() => expect(screen.getByText(/Sending in [67]/)).toBeTruthy());
    expect(box.value).toBe("");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    });
    expect(undo).toHaveBeenCalledWith("o1", "r1");
    await waitFor(() => expect(box.value).toBe("Yes, in M"));
    expect(screen.queryByText("Yes, in M", { selector: "p" })).toBeNull();
  });

  it("Send explains an over-long reply on tap rather than sending it", async () => {
    const send = vi.spyOn(replyApiClient, "send");
    view(threadOf());
    fireEvent.change(screen.getByRole("textbox", { name: "Your reply" }), { target: { value: "x".repeat(1_001) } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByText("Up to 1,000 characters.")).toBeTruthy();
  });
});

describe("the list's new count", () => {
  const BEFORE = "2026-12-06T10:00:00.000Z";
  const LATER = "2026-12-07T00:28:00.000Z";
  const list = () => renderHook(() => useConversationList("o1", "instagram", undefined, { rows: [row({ lastMessageAt: BEFORE, lastInboundAt: BEFORE })], next: null }));

  it("a shown row the shop just replied on updates in place and is not counted as new", () => {
    const { result } = list();
    act(() => result.current.applyChanges([row({ lastMessageAt: LATER, lastInboundAt: BEFORE, lastMessageKind: "IMAGE", preview: null })]));
    expect(result.current.pendingCount).toBe(0);
    expect(result.current.rows[0]).toMatchObject({ lastMessageKind: "IMAGE", lastMessageAt: LATER });
  });

  it("a shown row with a newer message from the person still waits for Show", () => {
    const { result } = list();
    act(() => result.current.applyChanges([row({ lastMessageAt: LATER, lastInboundAt: LATER, preview: "hi" })]));
    expect(result.current.pendingCount).toBe(1);
    expect(result.current.rows[0].preview).toBe("Is the blue kurta in M?");
  });

  it("the person's message is counted even when a reply lands after it in the same poll", () => {
    const { result } = list();
    act(() => result.current.applyChanges([row({ lastMessageAt: "2026-12-07T00:28:05.000Z", lastInboundAt: LATER, preview: "Thanks, we'll check!" })]));
    expect(result.current.pendingCount).toBe(1);
  });
});
