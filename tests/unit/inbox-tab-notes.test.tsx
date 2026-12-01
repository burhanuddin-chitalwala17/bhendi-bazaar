/** The Instagram tab's message-access note reads as inbox-instagram ux.md journey 5 wrote it (spec R8; D6). */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TabNotes } from "@/components/inbox/tab-notes";
import { INBOX_COPY } from "@/components/inbox/inbox-copy";
import { INSTAGRAM } from "@/components/channel/channel-copy";
import { INBOX_TAB_NOTE } from "@server/channels/conversation-source.types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

describe("the tab's note (inbox-instagram ux journey 5)", () => {
  it("says replies are off and opens the Turn on replies sheet from Show me how (spec R8)", () => {
    render(<TabNotes orgId="org-1" notes={[INBOX_TAB_NOTE.MESSAGES_OFF]} />);
    expect(screen.getByRole("status")).toHaveTextContent("Replies from here are off in Instagram");
    fireEvent.click(screen.getByRole("button", { name: INBOX_COPY.tabNote.showMeHow }));
    expect(screen.getByText(INSTAGRAM.sheet.title)).toBeInTheDocument();
  });

  it("shows nothing when the account has nothing to say", () => {
    const { container } = render(<TabNotes orgId="org-1" notes={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
