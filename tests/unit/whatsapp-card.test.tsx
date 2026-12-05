/**
 * The WhatsApp card, its checklist, the return notes and the disconnect dialog read as
 * connect-whatsapp ux.md wrote them (spec A4, A5, A6, A7; R9–R12, R14).
 */
import { catalogueLine } from "@server/channels/whatsapp-catalogue/catalogue-line";
import { CATALOGUE_LINE } from "@server/channels/whatsapp-catalogue/catalogue-view.types";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

import { channelsApiClient } from "@/components/channel/channelsApiClient";
import { WHATSAPP, WHATSAPP_RESULT_NOTE } from "@/components/channel/channel-copy";
import { WHATSAPP_SETTLE } from "@/components/channel/settle-copy";
import { WhatsAppCard } from "@/components/channel/whatsapp-card";
import { WhatsAppResultNote } from "@/components/channel/connect-result-note";
import { ChannelCardList } from "@/components/channel/channel-card-list";
import { DisconnectDialog } from "@/components/channel/disconnect-dialog";
import type { ConnectionRow } from "@server/channels/channel-connection.repository";
import { CARD_STATE, CONNECT_RESULT, type WhatsAppCardDTO, type WhatsAppCardFacts } from "@server/channels/channel-connection.types";
import { STEP_STATE, whatsappChecklist, type WhatsAppChecklistFacts } from "@server/channels/social/checklist";
import { maskNumber, whatsappCard } from "@server/channels/whatsapp-card";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));

const NOW = new Date("2026-12-03T10:00:00Z");
const HEALTH = { displayNumber: "+91 98765 43210", displayName: "Niqab Boutique", quality: "GREEN", tier: "TIER_1K", paymentSet: true };

const row = (over: Partial<ConnectionRow> = {}): ConnectionRow =>
  ({
    id: "c1",
    orgId: "o1",
    channel: "whatsapp",
    state: "CONNECTED",
    connectedAt: new Date("2026-11-22T10:00:00Z"),
    disconnectedAt: null,
    lastCheckedAt: new Date(NOW.getTime() - 120_000),
    lastErrorCode: null,
    healthJson: HEALTH,
    connectedBy: { name: "Farida", email: null },
    disconnectedBy: null,
    ...over,
  }) as ConnectionRow;
const NO_FACTS: WhatsAppCardFacts = { limitSet: false, autoRepliesOn: false, catalogue: null };
const card = (over: Partial<ConnectionRow> = {}, facts = NO_FACTS) => whatsappCard(row(over), true, facts, NOW)!;

const steps = (over: Partial<WhatsAppChecklistFacts> = {}) =>
  whatsappChecklist({ connected: true, limitSet: false, catalogueDone: false, templatesApproved: false, autoRepliesOn: false, ...over }).map(
    (s) => `${s.step}:${s.state}`,
  );

describe("the WhatsApp card's read model", () => {
  it("masks the number, never sending it whole (Q8)", () => {
    expect(maskNumber("+91 98765 43210")).toBe("+91 98•••• 3210");
    expect(maskNumber("98765 43210")).toBe("98•••• 3210");
    expect(maskNumber("+1 555")).toBe("+1 ••••");
    expect(card().number).toBe("+91 98•••• 3210");
  });

  it("is absent while WhatsApp is closed and the shop holds no connection, shown while it does", () => {
    expect(whatsappCard(undefined, false, NO_FACTS, NOW)).toBeNull();
    expect(whatsappCard(row({ state: "DISCONNECTED" }), false, NO_FACTS, NOW)).toBeNull();
    expect(whatsappCard(row(), false, NO_FACTS, NOW)?.state).toBe(CARD_STATE.CONNECTED);
    expect(whatsappCard(undefined, true, NO_FACTS, NOW)?.state).toBe(CARD_STATE.NOT_CONNECTED);
  });

  it("Setting up while the job runs; a failed setup is Not connected with Try again (R6)", () => {
    expect(card({ state: "SETTING_UP" }).state).toBe(CARD_STATE.SETTING_UP);
    const failed = card({ state: "SETUP_FAILED", lastErrorCode: "setup_failed", healthJson: null });
    expect(failed).toMatchObject({ state: CARD_STATE.NOT_CONNECTED, setupFailed: true, checklist: null, number: null });
  });

  it("a number without a payment method is still Connected (spec A5)", () => {
    expect(card({ healthJson: { ...HEALTH, paymentSet: false } })).toMatchObject({ state: CARD_STATE.CONNECTED, paymentSet: false });
  });

  it("an offboarded number turns Needs reconnecting with its reason (spec A6)", () => {
    expect(card({ state: "NEEDS_RECONNECT", lastErrorCode: "offboarded" })).toMatchObject({ state: CARD_STATE.NEEDS_RECONNECT, reason: "offboarded", checklist: null });
  });

  it("is stale a day after the last check", () => {
    expect(card().stale).toBe(false);
    expect(card({ lastCheckedAt: new Date(NOW.getTime() - 25 * 3_600_000) }).stale).toBe(true);
  });

  it("an unreadable health read shows no line rather than failing the page", () => {
    expect(card({ healthJson: { junk: true } })).toMatchObject({ number: null, quality: null, paymentSet: null });
  });
});

describe("the WhatsApp checklist (R14)", () => {
  it("ticks Connect, then gives the first open step as next", () => {
    expect(steps()).toEqual(["connect:done", "spending_limit:next", "catalogue:todo", "templates:todo", "auto_replies:todo"]);
    expect(steps({ limitSet: true, autoRepliesOn: true })).toEqual([
      "connect:done",
      "spending_limit:done",
      "catalogue:next",
      "templates:todo",
      "auto_replies:done",
    ]);
  });

  it("reads the page's facts from campaigns and automations", () => {
    const ticked = card({}, { limitSet: true, autoRepliesOn: false, catalogue: null }).checklist!;
    expect(ticked.find((s) => s.step === "spending_limit")?.state).toBe(STEP_STATE.DONE);
  });

  it("ticks the catalogue step once the first send has finished, and carries the line (whatsapp-catalogue D7)", () => {
    const line = catalogueLine({ connected: true, sent: 40, pending: 102, refused: 0, leftOutBy: {}, lastFinishedAt: null, lastFailed: false }, NOW);
    const adding = card({}, { ...NO_FACTS, catalogue: line });
    expect(adding.catalogue?.line).toBe(CATALOGUE_LINE.FIRST_USE);
    expect(adding.checklist!.find((s) => s.step === "catalogue")?.state).not.toBe(STEP_STATE.DONE);
    const done = card({}, { ...NO_FACTS, catalogue: { ...line, line: CATALOGUE_LINE.SUCCESS } });
    expect(done.checklist!.find((s) => s.step === "catalogue")?.state).toBe(STEP_STATE.DONE);
    expect(card({ state: "DISCONNECTED" }, { ...NO_FACTS, catalogue: line }).catalogue).toBeNull();
  });
});

describe("the WhatsApp card's Catalogue step (whatsapp-catalogue-import R9, Journey 1, 4)", () => {
  it("carries the settle only while connected; Done ticks Catalogue", () => {
    expect(whatsappCard(row({ settleState: "OPEN" }), true, NO_FACTS, NOW, 36)?.settle).toEqual({ state: "OPEN", toSettle: 36 });
    expect(card({ state: "NEEDS_RECONNECT", settleState: "OPEN" }).settle).toBeNull();
    const ticked = card({ settleState: "DONE" }).checklist!;
    expect(ticked.find((s) => s.step === "catalogue")?.state).toBe(STEP_STATE.DONE);
    expect(card({ settleState: "UNREADABLE" }).checklist!.find((s) => s.step === "catalogue")?.state).not.toBe(STEP_STATE.DONE);
  });
});

const dto = (over: Partial<WhatsAppCardDTO> = {}): WhatsAppCardDTO => ({ ...card(), ...over });

describe("the WhatsApp card reads as ux.md wrote it", () => {
  it("First use: the purpose, the private line and what changes", () => {
    render(<WhatsAppCard orgId="o1" card={whatsappCard(undefined, true, NO_FACTS, NOW)!} />);
    expect(screen.getByText(WHATSAPP.firstUse)).toBeTruthy();
    expect(screen.getByText(WHATSAPP.whatChanges)).toBeTruthy();
    expect(screen.getByText("Not connected")).toBeTruthy();
    expect(screen.getByRole("button", { name: WHATSAPP.connect })).toBeTruthy();
  });

  it("a failed setup says so and offers Try again", () => {
    render(<WhatsAppCard orgId="o1" card={card({ state: "SETUP_FAILED", lastErrorCode: "setup_failed" })} />);
    expect(screen.getByText(/couldn't finish setting it up/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("Setting up: no badge, then the longer lines, and a redraw once setup ends", async () => {
    vi.useFakeTimers();
    const poll = vi.spyOn(channelsApiClient, "whatsappSettingUp").mockResolvedValueOnce({ settingUp: true }).mockResolvedValue({ settingUp: false });
    render(<WhatsAppCard orgId="o1" card={dto({ state: CARD_STATE.SETTING_UP, checklist: null, connectedAt: new Date().toISOString() })} />);
    expect(screen.getByText(WHATSAPP.settingUp)).toBeTruthy();
    expect(screen.queryByText("● Connected")).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(3_100));
    expect(screen.getByText(WHATSAPP.settingUpLong)).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTimeAsync(3_000));
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(screen.getByText(WHATSAPP.settingUpSlow)).toBeTruthy();
    expect(refresh).toHaveBeenCalledTimes(1);
    poll.mockRestore();
    vi.useRealTimers();
  });

  it("Setting up after a reload counts from the sign-up: past a minute it is Slow at once (ux.md Slow)", () => {
    vi.spyOn(channelsApiClient, "whatsappSettingUp").mockResolvedValue({ settingUp: true });
    render(<WhatsAppCard orgId="o1" card={dto({ state: CARD_STATE.SETTING_UP, checklist: null, connectedAt: new Date(Date.now() - 90_000).toISOString() })} />);
    expect(screen.getByText(WHATSAPP.settingUpSlow)).toBeTruthy();
    vi.restoreAllMocks();
  });

  it("Connected, setup open: masked number and name, and the checklist", () => {
    render(<WhatsAppCard orgId="o1" card={card()} />);
    expect(screen.getByText("+91 98•••• 3210 · Niqab Boutique")).toBeTruthy();
    const list = screen.getByRole("list", { name: WHATSAPP.stepsLabel });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Connect",
      "Spending limit",
      "Catalogue",
      "Templates",
      "Auto-replies",
    ]);
    expect(screen.getByRole("link", { name: "Auto-replies" }).getAttribute("href")).toBe("/org/o1/inbox/settings");
  });

  it("Catalogue to settle: the count, opening the WhatsApp Listings page; settled: all in your catalogue (ux Card step texts)", () => {
    const { unmount } = render(<WhatsAppCard orgId="o1" card={whatsappCard(row({ settleState: "OPEN" }), true, NO_FACTS, NOW, 36)!} />);
    expect(screen.getByRole("link", { name: WHATSAPP_SETTLE.cardToSettle(36) }).getAttribute("href")).toBe("/org/o1/channels/whatsapp/listings");
    unmount();
    render(<WhatsAppCard orgId="o1" card={card({ settleState: "DONE" })} />);
    expect(screen.getByText(WHATSAPP_SETTLE.cardAllIn)).toBeTruthy();
  });

  it("Can't read the catalogue: the plain line, Use the bulk sheet and Skip (spec A6)", async () => {
    const skip = vi.spyOn(channelsApiClient, "settleWhatsAppSkip").mockResolvedValue({ result: { started: true } });
    render(<WhatsAppCard orgId="o1" card={card({ settleState: "UNREADABLE" })} />);
    expect(screen.getByText(WHATSAPP_SETTLE.unreadable)).toBeTruthy();
    expect(screen.getByRole("link", { name: WHATSAPP_SETTLE.useBulkSheet }).getAttribute("href")).toBe("/org/o1/products/bulk");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: WHATSAPP_SETTLE.skip })));
    expect(skip).toHaveBeenCalledWith("o1");
    expect(refresh).toHaveBeenCalled();
    skip.mockRestore();
  });

  it("Setup done: the health line, who connected it, and Disconnect", () => {
    const done = dto({ checklist: whatsappChecklist({ connected: true, limitSet: true, catalogueDone: true, templatesApproved: true, autoRepliesOn: true }) });
    render(<WhatsAppCard orgId="o1" card={done} />);
    expect(screen.getByText("Quality: High · Payments set up")).toBeTruthy();
    expect(screen.getByText(/Connected by Farida/)).toBeTruthy();
    expect(screen.getByText("Setup done")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeTruthy();
  });

  it("No payment method: still Connected, the line and Add payment method (spec A5)", () => {
    render(<WhatsAppCard orgId="o1" card={card({ healthJson: { ...HEALTH, paymentSet: false } })} />);
    expect(screen.getByText("● Connected")).toBeTruthy();
    expect(screen.getByText(WHATSAPP.noPayment)).toBeTruthy();
    expect(screen.getByRole("link", { name: WHATSAPP.addPayment }).getAttribute("target")).toBe("_blank");
  });

  it("Quality Low: the red chip, the line and Why?", () => {
    render(<WhatsAppCard orgId="o1" card={card({ healthJson: { ...HEALTH, quality: "RED" } })} />);
    expect(screen.getByText(WHATSAPP.qualityLowChip)).toBeTruthy();
    expect(screen.getByText(WHATSAPP.qualityLow)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Why?" })).toBeTruthy();
  });

  it("Needs reconnecting: each reason, Reconnect and Disconnect (spec A6)", () => {
    const { unmount } = render(<WhatsAppCard orgId="o1" card={card({ state: "NEEDS_RECONNECT", lastErrorCode: "offboarded" })} />);
    expect(screen.getByText("Your WhatsApp Business app was set up on another phone, so the connection stopped.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reconnect" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeTruthy();
    unmount();
    render(<WhatsAppCard orgId="o1" card={card({ state: "NEEDS_RECONNECT", lastErrorCode: "removed_in_app" })} />);
    expect(screen.getByText("Bhendi Bazaar was removed in Meta Business Suite.")).toBeTruthy();
  });

  it("Stale: amber Last checked and Check now", () => {
    // The read model is built at NOW and the line reads the clock, so both must be NOW or the test rots by date.
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    try {
      render(<WhatsAppCard orgId="o1" card={card({ lastCheckedAt: new Date(NOW.getTime() - 3 * 86_400_000) })} />);
      expect(screen.getByText("Last checked 3 days ago").className).toContain("text-warning");
      expect(screen.getByRole("button", { name: "Check now" })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("sits after Instagram once open, and leaves Coming soon", () => {
    render(<ChannelCardList orgId="o1" cards={[]} storePath={null} storeLabel={null} whatsapp={card()} />);
    expect(screen.getAllByText("WhatsApp")).toHaveLength(1);
    expect(screen.queryByText(WHATSAPP.purpose)).toBeTruthy();
  });
});

describe("the disconnect dialog and the return notes", () => {
  it("says what stops and what stays, and disconnects WhatsApp (spec A7)", async () => {
    const disconnect = vi.spyOn(channelsApiClient, "disconnect").mockResolvedValue(undefined as never);
    render(<DisconnectDialog orgId="o1" channel="whatsapp" label="WhatsApp" open onOpenChange={() => undefined} />);
    expect(screen.getByText(WHATSAPP.disconnect.stops)).toBeTruthy();
    expect(screen.getByText(WHATSAPP.disconnect.stays)).toBeTruthy();
    expect(screen.getByText(WHATSAPP.disconnect.revoke)).toBeTruthy();
    expect(screen.queryByText(/Watch out/)).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Disconnect" })));
    expect(disconnect).toHaveBeenCalledWith("o1", "whatsapp");
    disconnect.mockRestore();
  });

  it.each([CONNECT_RESULT.CANCELLED, CONNECT_RESULT.OTHER_SHOP, CONNECT_RESULT.DIFFERENT_ACCOUNT])(
    "the %s note reads as written (spec A4)",
    (result) => {
      render(<WhatsAppResultNote orgId="o1" result={result} />);
      expect(screen.getByText(WHATSAPP_RESULT_NOTE[result].text)).toBeTruthy();
    },
  );

  it("a different number offers Disconnect", () => {
    render(<WhatsAppResultNote orgId="o1" result={CONNECT_RESULT.DIFFERENT_ACCOUNT} />);
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeTruthy();
  });
});
