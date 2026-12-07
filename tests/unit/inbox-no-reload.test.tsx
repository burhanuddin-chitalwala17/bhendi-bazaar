/**
 * The inbox never re-renders its page to move between chats, tabs or filters, nor to follow the feed
 * (inbox-core Q32): only the list or the thread re-reads, and the counts are read on their own, per shop.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";

const nav = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  params: { conversationId: "c1" } as Record<string, string>,
  /** Set to hold `useSearchParams` back, as Next does for a transition after pushState. */
  lagging: null as string | null,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: nav.refresh, push: nav.push }),
  usePathname: () => "/org/o1/inbox",
  useParams: () => nav.params,
  useSearchParams: () => new URLSearchParams(nav.lagging ?? window.location.search),
}));

import { InboxTabs } from "@/components/inbox/inbox-tabs";
import { ListPane } from "@/components/inbox/list-pane";
import { ThreadPaneMark, ThreadPaneProvider } from "@/components/inbox/thread-pane";
import { inboxApiClient } from "@/components/inbox/inboxApiClient";
import { refreshInboxCounts, resetInboxCounts, useInboxCounts } from "@/components/inbox/useInboxCounts";
import type { ConversationRowDTO, InboxPlatform } from "@server/inbox/inbox-view.types";

const row = (over: Partial<ConversationRowDTO>): ConversationRowDTO =>
  ({
    id: "c1", platform: "instagram", kind: "DM", personName: "Ayesha", personHandle: null, preview: "hi", lastMessageKind: "text",
    lastMessageAt: "2026-12-06T10:00:00.000Z", unread: false, needsYou: false, autoAnswered: false, ...over,
  }) as ConversationRowDTO;
const pageOf = (rows: ConversationRowDTO[]) => ({ rows, next: null, after: "1", notes: [] });
const nameOf = (platform: InboxPlatform, filter?: string) => `${platform === "whatsapp" ? "Bilal" : "Ayesha"}${filter ? ` ${filter}` : ""}`;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  nav.refresh.mockClear();
  nav.push.mockClear();
  nav.lagging = null;
  resetInboxCounts();
  window.history.replaceState(null, "", "/");
});

describe("switching tabs and filters re-reads the list alone", () => {
  const tabs = [{ platform: "instagram" as const, connected: true, handle: null }, { platform: "whatsapp" as const, connected: true, handle: null }];
  const counts = { menu: 0, platforms: [] };
  const inbox = (page: ReturnType<typeof pageOf> | null = pageOf([row({})])) => (
    <InboxTabs orgId="o1" tabs={tabs} counts={counts} countsReadAt={0} initial={{ platform: "instagram", filterKey: "all", page }} />
  );
  const lists = () => {
    vi.spyOn(inboxApiClient, "changes").mockResolvedValue(null);
    return vi.spyOn(inboxApiClient, "list").mockImplementation(async (_o, q) => pageOf([row({ id: `${q.platform}-${q.filter}`, platform: q.platform, personName: nameOf(q.platform, q.filter) })]));
  };
  const start = () => window.history.replaceState(null, "", "/org/o1/inbox?tab=instagram&filter=all");

  it("WhatsApp shows its own list in place: the address follows, the page is neither navigated nor refreshed", async () => {
    start();
    const list = lists();
    render(inbox());
    expect(screen.getByText("Ayesha")).toBeTruthy();
    expect(list).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("link", { name: "WhatsApp" }));
    expect(await screen.findByText("Bilal")).toBeTruthy();
    expect(list).toHaveBeenCalledWith("o1", { platform: "whatsapp", filter: undefined });
    expect(window.location.search).toBe("?tab=whatsapp&filter=all");
    expect(nav.push).not.toHaveBeenCalled();
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("a filter switches in place too", async () => {
    start();
    lists();
    render(inbox());
    fireEvent.click(screen.getByRole("link", { name: /Unread/ }));
    expect(await screen.findByText("Ayesha unread")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Unread/ }).getAttribute("aria-current")).toBe("page");
  });

  it("the choice shows at once, before the address hook catches up", async () => {
    start();
    lists();
    render(inbox());
    nav.lagging = "?tab=instagram&filter=all";
    fireEvent.click(screen.getByRole("link", { name: "WhatsApp" }));
    expect(screen.getByRole("link", { name: "WhatsApp" }).getAttribute("aria-current")).toBe("page");
    expect(await screen.findByText("Bilal")).toBeTruthy();
  });

  it("Back returns to the tab it came from", async () => {
    start();
    const list = lists();
    const { rerender } = render(inbox());
    fireEvent.click(screen.getByRole("link", { name: "WhatsApp" }));
    await screen.findByText("Bilal");
    await act(async () => window.history.replaceState(null, "", "/org/o1/inbox?tab=instagram&filter=all"));
    rerender(inbox());
    await waitFor(() => expect(list).toHaveBeenLastCalledWith("o1", { platform: "instagram", filter: undefined }));
    expect(await screen.findByText("Ayesha")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Instagram" }).getAttribute("aria-current")).toBe("page");
  });

  it("a slow reply for a tab just left never shows under the one chosen", async () => {
    start();
    vi.spyOn(inboxApiClient, "changes").mockResolvedValue(null);
    let releaseWhatsApp!: () => void;
    vi.spyOn(inboxApiClient, "list").mockImplementation(async (_o, q) => {
      if (q.platform === "whatsapp") await new Promise<void>((resolve) => (releaseWhatsApp = resolve));
      return pageOf([row({ id: q.platform, platform: q.platform, personName: nameOf(q.platform, "late") })]);
    });
    render(inbox());
    fireEvent.click(screen.getByRole("link", { name: "WhatsApp" }));
    fireEvent.click(screen.getByRole("link", { name: "Instagram" }));
    expect(await screen.findByText("Ayesha late")).toBeTruthy();
    await act(async () => releaseWhatsApp());
    expect(screen.queryByText("Bilal late")).toBeNull();
  });

  it("a failed first read offers Try again, which reads the list here", async () => {
    start();
    const list = lists();
    render(inbox(null));
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Ayesha")).toBeTruthy();
    expect(list).toHaveBeenCalledExactlyOnceWith("o1", { platform: "instagram", filter: undefined });
  });

  it("a click with a modifier still opens the tab's address, in a new tab", () => {
    start();
    const list = lists();
    render(inbox());
    const link = screen.getByRole("link", { name: "WhatsApp" });
    expect(fireEvent.click(link, { metaKey: true })).toBe(true);
    expect(list).not.toHaveBeenCalled();
    expect(link.getAttribute("href")).toBe("/org/o1/inbox?tab=whatsapp&filter=all");
  });
});

describe("the counts follow the feed, for their own shop only", () => {
  it("a newer read replaces the server's numbers; another shop's or an older one never does", async () => {
    vi.spyOn(inboxApiClient, "counts").mockResolvedValue({ menu: 7, platforms: [] });
    const now = Date.now();
    const shopA = renderHook(() => useInboxCounts("A", now - 1000));
    const shopB = renderHook(() => useInboxCounts("B", now - 1000));
    const laterRender = renderHook(() => useInboxCounts("A", now + 60_000));
    await act(() => refreshInboxCounts("A"));
    expect(shopA.result.current?.menu).toBe(7);
    expect(shopB.result.current).toBeNull();
    expect(laterRender.result.current).toBeNull();
  });
});

describe("switching chats keeps the list beside the thread", () => {
  const desktop = () => vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(min-width: 1024px)", addEventListener: vi.fn(), removeEventListener: vi.fn() }));

  it("the list is read once, and moving to another chat only moves the mark", async () => {
    desktop();
    vi.spyOn(inboxApiClient, "changes").mockResolvedValue(null);
    const list = vi.spyOn(inboxApiClient, "list").mockResolvedValue(pageOf([row({ id: "c1" }), row({ id: "c2", personName: "Bilal" })]));
    const pane = () => (
      <ThreadPaneProvider>
        <ListPane orgId="o1" />
        <ThreadPaneMark platform="instagram" />
      </ThreadPaneProvider>
    );
    const { rerender } = render(pane());
    await waitFor(() => expect(screen.getByRole("link", { name: /Bilal/ }).getAttribute("aria-current")).toBeNull());

    nav.params = { conversationId: "c2" };
    rerender(pane());
    await waitFor(() => expect(screen.getByRole("link", { name: /Bilal/ }).getAttribute("aria-current")).toBe("page"));
    expect(list).toHaveBeenCalledTimes(1);
    nav.params = { conversationId: "c1" };
  });

  it("beside a chat that never loaded, the pane shows nothing rather than loading forever", () => {
    desktop();
    const list = vi.spyOn(inboxApiClient, "list");
    const { container } = render(
      <ThreadPaneProvider>
        <ListPane orgId="o1" />
      </ThreadPaneProvider>,
    );
    expect(container.innerHTML).toBe("");
    expect(list).not.toHaveBeenCalled();
  });
});
