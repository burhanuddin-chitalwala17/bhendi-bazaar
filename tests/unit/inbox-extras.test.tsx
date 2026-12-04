/**
 * What inbox-core U5 put off (its Q26), built later (Q28): photos and videos inline.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/org/o1/inbox" }));

import { MessageBubble } from "@/components/inbox/message-bubble";
import type { MessageDTO } from "@server/inbox/inbox-view.types";

const NOW = new Date().toISOString();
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
const bubble = (m: MessageDTO) =>
  render(
    <ul>
      <MessageBubble orgId="o1" platform="whatsapp" message={m} names={{}} onUndo={vi.fn()} onRetry={vi.fn()} />
    </ul>,
  );

describe("photos and videos show in the thread (inbox-whatsapp ux journey 6)", () => {
  it("a photo shows inline from the media route, with its caption, and opens full size", () => {
    bubble(message({ kind: "IMAGE", hasAttachment: true, body: "This one" }));
    const photo = screen.getByRole("img", { name: "Photo" });
    expect(photo.getAttribute("src")).toBe("/api/org/o1/inbox/messages/m1/media");
    expect(photo.getAttribute("loading")).toBe("lazy");
    expect(photo.closest("a")?.getAttribute("href")).toBe("/api/org/o1/inbox/messages/m1/media");
    expect(screen.getByText("This one")).toBeTruthy();
  });

  it("a video plays in the thread, loading nothing until asked", () => {
    const { container } = bubble(message({ kind: "VIDEO", hasAttachment: true, body: null }));
    const video = container.querySelector("video");
    expect(video?.getAttribute("src")).toBe("/api/org/o1/inbox/messages/m1/media");
    expect(video?.getAttribute("preload")).toBe("none");
  });

  it("a photo whose file did not reach us is named, not drawn", () => {
    bubble(message({ kind: "IMAGE", hasAttachment: false, body: null }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Photo")).toBeTruthy();
  });

  it("a document stays a link to open", () => {
    const { container } = bubble(message({ kind: "DOCUMENT", hasAttachment: true, body: null }));
    expect(screen.getByRole("link", { name: "Document" })).toBeTruthy();
    expect(container.querySelector("img, video")).toBeNull();
  });
});
