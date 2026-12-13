/**
 * The bulk page (bulk-publish ux.md): the bar, fix groups with their pages, page suggestions, the ticked review and
 * Send's answers. The server's side of A1–A5 is proven in bulk-publish-read and bulk-run; this is what the shop sees.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { BulkPublish } from "@/components/channel/bulk-publish";
import { fixAction, openingStep } from "@/components/channel/bulk-steps";
import type { BulkOverviewDTO, BulkRunDTO, BulkRunItemDTO } from "@server/channels/bulk-publish.types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/components/subscriptions/locked-action", () => ({ LockedAction: ({ children }: { children: React.ReactNode }) => children }));
const api = vi.hoisted(() => ({ start: vi.fn(), run: vi.fn(), change: vi.fn(), send: vi.fn(), overview: vi.fn() }));
vi.mock("@/components/channel/bulkPublishApiClient", () => ({ bulkPublishApiClient: api }));
const toastInfo = vi.fn();
vi.mock("sonner", () => ({ toast: { info: (...a: unknown[]) => toastInfo(...a), success: vi.fn(), error: vi.fn() } }));

const overview = (over: Partial<BulkOverviewDTO> = {}): BulkOverviewDTO => ({
  source: "amazon",
  connected: true,
  counts: { there: 40, ready: 180, needsFix: 80, leftOut: 0 },
  groups: [
    { key: "no_description", fix: "no_description", fact: null, label: null, productIds: Array.from({ length: 30 }, (_, i) => `d${i}`) },
    { key: "missing_fact:material", fix: "missing_fact", fact: "material", label: "Material", productIds: Array.from({ length: 30 }, (_, i) => `m${i}`) },
    { key: "no_photo", fix: "no_photo", fact: null, label: null, productIds: Array.from({ length: 12 }, (_, i) => `p${i}`) },
    { key: "no_category", fix: "no_category", fact: null, label: null, productIds: ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"] },
  ],
  ...over,
});

const item = (id: string, over: Partial<BulkRunItemDTO> = {}): BulkRunItemDTO => ({
  productId: id, name: `Kurta ${id}`, action: "create", ticked: true,
  page: { mode: "offer", externalId: `B0${id}`, title: `Amazon page ${id}`, family: false, chosen: false },
  fields: [], outcome: "waiting", reason: null, ...over,
});

const run = (over: Partial<BulkRunDTO> = {}): BulkRunDTO => ({
  id: "run1", source: "amazon", state: "reviewing", version: 3, createsHere: true,
  suggested: { done: 2, of: 2 }, progress: { done: 0, of: 3 },
  items: [item("a"), item("b", { page: { mode: "new", externalId: null, title: null, family: false, chosen: false } }), item("c", { action: "update", page: null, fields: ["price"] })],
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
});

describe("bulk page", () => {
  it("counts the shop's products and groups what needs a fix, opening on Fix (spec A1)", () => {
    render(<BulkPublish orgId="o1" overview={overview()} initialRun={null} />);
    expect(screen.getByText("40 there · 180 ready · 80 need a fix · 0 left out")).toBeTruthy();
    expect(screen.getByText("No description · 30")).toBeTruthy();
    expect(screen.getByText("Missing material · 30")).toBeTruthy();
    expect(screen.getByRole("button", { name: "1 Fix" }).getAttribute("aria-current")).toBe("step");
    expect(api.start).not.toHaveBeenCalled();
  });

  it("opens a missing fact's group on readiness-fix's page for that fact, and says the register's groups are ours (spec A2)", () => {
    render(<BulkPublish orgId="o1" overview={overview()} initialRun={null} />);
    const fix = screen.getAllByRole("link", { name: "Fix 30" }).map((a) => a.getAttribute("href"));
    expect(fix).toContain("/org/o1/products/fix?channel=amazon&fact=material");
    expect(screen.getByText("No category on the channel yet · 8")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Fix 8" })).toBeNull();
    expect(fixAction("o1", "amazon", { key: "k", fix: "no_photo", fact: null, label: null, productIds: ["p1"] })).toEqual({ kind: "link", href: "/org/o1/products/p1/edit" });
  });

  it("accepts every suggestion at the version read, and Send sends the ticked at that version (spec A3)", async () => {
    api.change.mockResolvedValue(run({ version: 4 }));
    api.send.mockResolvedValue({ refused: null, stale: 0, sending: 3 });
    api.run.mockResolvedValue(run({ version: 4, state: "sending", progress: { done: 1, of: 3 } }));
    render(<BulkPublish orgId="o1" overview={overview({ counts: { there: 40, ready: 180, needsFix: 0, leftOut: 0 }, groups: [] })} initialRun={run()} />);
    expect(screen.getByText("1 match a page on Amazon by barcode · 1 need a new page")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept all suggestions" }));
    await waitFor(() => expect(api.change).toHaveBeenCalledWith("o1", "amazon", "run1", { version: 3, change: { kind: "accept_all" } }));
    fireEvent.click(screen.getByRole("button", { name: "3 Review" }));
    fireEvent.click(screen.getByRole("button", { name: "Send 3" }));
    await waitFor(() => expect(api.send).toHaveBeenCalledWith("o1", "amazon", "run1", { version: 4 }));
    expect(await screen.findByText("Sending · 1 of 3")).toBeTruthy();
  });

  it("unticks one product at the version read, and the button counts what is ticked (journey 2)", async () => {
    api.change.mockResolvedValue(run({ version: 4, items: run().items.map((i) => (i.productId === "a" ? { ...i, ticked: false } : i)) }));
    render(<BulkPublish orgId="o1" overview={overview({ counts: { there: 0, ready: 2, needsFix: 0, leftOut: 0 }, groups: [] })} initialRun={run()} />);
    fireEvent.click(screen.getByRole("button", { name: "3 Review" }));
    fireEvent.click(screen.getByLabelText("Send Kurta a"));
    await waitFor(() => expect(api.change).toHaveBeenCalledWith("o1", "amazon", "run1", { version: 3, change: { kind: "tick", ticked: false, productIds: ["a"] } }));
    expect(await screen.findByRole("button", { name: "Send 2" })).toBeTruthy();
  });

  it("says Nothing new to send when a second run has nothing left (spec A4)", async () => {
    api.send.mockResolvedValue({ refused: "nothing_new", stale: 0, sending: 0 });
    render(<BulkPublish orgId="o1" overview={overview({ counts: { there: 220, ready: 0, needsFix: 80, leftOut: 0 } })} initialRun={run({ items: [] })} />);
    fireEvent.click(screen.getByRole("button", { name: "3 Review" }));
    fireEvent.click(screen.getByRole("button", { name: "Send 0" }));
    await waitFor(() => expect(toastInfo).toHaveBeenCalledWith("Nothing new to send"));
  });

  it("names the stale count and starts a fresh review (ux.md Stale)", async () => {
    api.send.mockResolvedValue({ refused: "stale", stale: 12, sending: 0 });
    api.start.mockResolvedValue(run({ id: "run2", version: 0 }));
    render(<BulkPublish orgId="o1" overview={overview({ groups: [], counts: { there: 0, ready: 3, needsFix: 0, leftOut: 0 } })} initialRun={run()} />);
    fireEvent.click(screen.getByRole("button", { name: "3 Review" }));
    fireEvent.click(screen.getByRole("button", { name: "Send 3" }));
    await waitFor(() => expect(toastInfo).toHaveBeenCalledWith("12 changed since you reviewed. Review again."));
    await waitFor(() => expect(api.start).toHaveBeenCalledWith("o1", "amazon"));
  });

  it("shows WhatsApp only its fixes, grouped by why, with no steps and no run (spec A5)", () => {
    render(
      <BulkPublish
        orgId="o1"
        overview={overview({ source: "whatsapp", counts: { there: 30, ready: 0, needsFix: 12, leftOut: 0 }, groups: [
          { key: "no_photo", fix: "no_photo", fact: null, label: null, productIds: Array.from({ length: 7 }, (_, i) => `p${i}`) },
          { key: "refused", fix: "refused", fact: null, label: null, productIds: Array.from({ length: 5 }, (_, i) => `r${i}`) },
        ] })}
        initialRun={null}
      />,
    );
    expect(screen.getByText("No photo · 7")).toBeTruthy();
    expect(screen.getByText("Turned down · 5")).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(api.start).not.toHaveBeenCalled();
  });

  it("puts the Seller Hub line in step 2's place on Flipkart (journey 5)", () => {
    render(<BulkPublish orgId="o1" overview={overview({ source: "flipkart", groups: [], counts: { there: 5, ready: 0, needsFix: 0, leftOut: 0 } })} initialRun={run({ source: "flipkart", createsHere: false, items: [item("c", { action: "update", page: null })] })} />);
    fireEvent.click(screen.getByRole("button", { name: "2 Pages" }));
    expect(screen.getByText("New products are created in Flipkart Seller Hub. Changes to products already there are sent from here.")).toBeTruthy();
  });

  it("starts a run when a reviewing step opens with none at work (Q6)", async () => {
    api.start.mockResolvedValue(run());
    render(<BulkPublish orgId="o1" overview={overview({ groups: [], counts: { there: 0, ready: 3, needsFix: 0, leftOut: 0 } })} initialRun={null} />);
    await waitFor(() => expect(api.start).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Kurta a")).toBeTruthy();
  });

  it("says everything is there when nothing is ready or to fix (ux.md Empty)", () => {
    render(<BulkPublish orgId="o1" overview={overview({ groups: [], counts: { there: 220, ready: 0, needsFix: 0, leftOut: 0 } })} initialRun={null} />);
    expect(screen.getByText("All your products are on Amazon.")).toBeTruthy();
  });

  it("opens a send in flight on Review, with progress (ux.md Sending)", () => {
    const sending = run({ state: "sending", progress: { done: 64, of: 192 } });
    expect(openingStep(overview(), sending)).toBe("review");
    render(<BulkPublish orgId="o1" overview={overview()} initialRun={sending} />);
    expect(screen.getByText("Sending · 64 of 192")).toBeTruthy();
  });

  it("keeps the done panel when the send finishes, starting no new run (ux.md Success)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      api.run.mockResolvedValue(run({ state: "done", progress: { done: 3, of: 3 } }));
      render(<BulkPublish orgId="o1" overview={overview({ groups: [], counts: { there: 0, ready: 3, needsFix: 0, leftOut: 0 } })} initialRun={run({ state: "sending" })} />);
      await vi.advanceTimersByTimeAsync(3_500);
      expect(await screen.findByText("3 sent. Each shows its result on its listing.")).toBeTruthy();
      expect(api.start).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks to reconnect instead of checking forever when the channel is disconnected (ux.md Refused)", () => {
    render(<BulkPublish orgId="o1" overview={overview({ connected: false, groups: [], counts: { there: 0, ready: 3, needsFix: 0, leftOut: 0 } })} initialRun={null} />);
    expect(screen.getByText("Amazon needs reconnecting before anything can be sent.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Reconnect" }).getAttribute("href")).toBe("/org/o1/channels");
    expect(screen.queryByText("Checking your products…")).toBeNull();
    expect(api.start).not.toHaveBeenCalled();
  });
});
