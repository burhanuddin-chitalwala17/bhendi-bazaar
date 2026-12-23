/**
 * ai-listing-assist unit 7, on screen: W6 the admin's fourth plan row (A15's switch), W7 image enhancement's paused
 * line before a tap (A17), W8 the privacy notice (A16). Words are ux.md's, exactly.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { FEATURE } from "@server/subscriptions/feature-access.types";

const h = vi.hoisted(() => ({ planFor: vi.fn(), usage: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/" }));
vi.mock("@server/subscriptions/feature-access.service", () => ({ featureAccessService: { planFor: h.planFor } }));
vi.mock("@/components/product/enhancementRunApiClient", () => ({
  enhancementRunApiClient: { usage: h.usage, request: vi.fn(), get: vi.fn(), decide: vi.fn() },
}));

import { AdminOrgPlan } from "@/components/subscriptions/admin-org-plan";
import { ImproveDialog } from "@/components/product/improve-dialog";
import { StorePolicies } from "@/components/support/store-policies";

const row = (feature: string, enabled: boolean) => ({ feature, enabled, changedAt: "2026-12-19T00:00:00Z", changedBy: { name: "Asha", email: "a@x.in" } });

describe("W6 — the admin's Plan tab", () => {
  beforeEach(() => {
    h.planFor.mockResolvedValue({ homeBrand: false, switches: [row(FEATURE.CHANNELS, true), row(FEATURE.AI_LISTING, true)] });
  });

  it("leads with what the shop can use, since AI listing is free", async () => {
    render(await AdminOrgPlan({ orgId: "o1", shop: "Zara" }));
    expect(screen.getByText("What this shop can use. Changes apply on the shop's next screen.")).toBeInTheDocument();
  });

  it("shows the AI listing row with its words", async () => {
    render(await AdminOrgPlan({ orgId: "o1", shop: "Zara" }));
    expect(screen.getByText("AI listing")).toBeInTheDocument();
    expect(screen.getByText("Write it for me, Add many products, suggestions in the product chat, voice and video. Free.")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "AI listing for this shop" })).toBeChecked();
  });

  it("asks before turning it off, and says what stops and what keeps working", async () => {
    render(await AdminOrgPlan({ orgId: "o1", shop: "Zara" }));
    fireEvent.click(screen.getByRole("switch", { name: "AI listing for this shop" }));
    expect(await screen.findByText("Turn off AI listing for Zara?")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Write it for me, bulk sorting, suggestions in the product chat, voice and video stop for this shop. Questions, the form, the chat's question cards and drafts keep working.",
      ),
    ).toBeInTheDocument();
  });
});

describe("W7 — Improve photos, paused (A17)", () => {
  const target = { ref: "https://img/x.jpg", assetId: "a1" };
  const usage = (over: object) => ({ used: 1, allowance: 25, paused: false, pauseReason: null, pausedUntil: null, ...over });
  const open = () => render(<ImproveDialog orgId="o1" target={target} onClose={() => undefined} onAccepted={() => undefined} />);

  it("says the platform's monthly limit before any tap, naming the month in Indian time", async () => {
    h.usage.mockResolvedValue({ usage: usage({ pausedUntil: "2027-01-31T18:30:00.000Z" }) });
    open();
    expect(await screen.findByText("Enhancement is paused until 1 February: the platform's monthly limit is reached.")).toBeInTheDocument();
    expect(screen.queryByText(/of 25 this month/)).toBeNull();
  });

  it("keeps today's count line when no platform limit is reached", async () => {
    h.usage.mockResolvedValue({ usage: usage({}) });
    open();
    await waitFor(() => expect(screen.getByText(/1 of 25 this month\./)).toBeInTheDocument());
    expect(screen.queryByText(/paused until/)).toBeNull();
  });

  it("keeps the shop's own pause in its own words", async () => {
    h.usage.mockResolvedValue({ usage: usage({ paused: true, pauseReason: "Unpaid invoice", pausedUntil: "2027-01-31T18:30:00.000Z" }) });
    open();
    expect(await screen.findByText("Enhancement is paused for your shop: Unpaid invoice.")).toBeInTheDocument();
  });

  it("does not show the previous opening's line while the next read is out", async () => {
    h.usage.mockResolvedValueOnce({ usage: usage({ pausedUntil: "2027-01-31T18:30:00.000Z" }) });
    const view = open();
    await screen.findByText(/paused until 1 February/);
    h.usage.mockReturnValueOnce(new Promise(() => undefined));
    view.rerender(<ImproveDialog orgId="o1" target={null} onClose={() => undefined} onAccepted={() => undefined} />);
    view.rerender(<ImproveDialog orgId="o1" target={target} onClose={() => undefined} onAccepted={() => undefined} />);
    expect(screen.queryByText(/paused until 1 February/)).toBeNull();
  });

  it("does not read usage while closed", () => {
    h.usage.mockClear();
    render(<ImproveDialog orgId="o1" target={null} onClose={() => undefined} onAccepted={() => undefined} />);
    expect(h.usage).not.toHaveBeenCalled();
  });
});

describe("W8 — the privacy notice (A16)", () => {
  it("names the use of photos and notes, in the owner's approved words, inside the privacy section", () => {
    const { container } = render(<StorePolicies holdMinutes={30} updatedOn="19 December 2026" />);
    const notice = screen.getByText(
      "To write product suggestions for you, the photos and notes you add to a product are sent to our AI provider, Google (Gemini). The provider uses them only to write the suggestion and does not use them to train or improve its models. It keeps a copy for a limited time, only to detect misuse, and may handle it in other countries. You can always write a listing yourself instead.",
    );
    expect(container.querySelector("#privacy")).toContainElement(notice);
  });
});

describe("V6 — the privacy notice names spoken notes (voice-input A12)", () => {
  it("adds the signed-off sentence on spoken notes right after the suggestions paragraph, inside the privacy section (A12)", () => {
    const { container } = render(<StorePolicies holdMinutes={30} updatedOn="19 December 2026" />);
    const sentence = "If you speak a note instead of typing, the recording is sent to our AI provider to be written out. As above, the provider does not use it to train or improve its models and keeps a copy only for a limited time, to detect misuse. We keep it privately, never show it to anyone, and delete it once it has been written out or can't be.";
    const paragraph = screen.getByText((text) => text.includes(sentence));
    expect(container.querySelector("#privacy")).toContainElement(paragraph);
  });
});
