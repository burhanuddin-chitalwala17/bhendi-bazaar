/** The Auto-replies tab draws ux.md's state matrix (enquiry-autoreplies unit 3; R1, R4, R8). Requests are stubbed. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AutoRepliesTab } from "@/components/inbox/auto-replies-tab";
import { AUTO_REPLIES_COPY as COPY } from "@/components/inbox/auto-replies-copy";
import { ApiError } from "@/lib/api-error";
import type { AutoRepliesTabDTO } from "@server/automations/auto-replies.types";

const client = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), timing: vi.fn(), tryIt: vi.fn() }));
vi.mock("@/components/inbox/autoRepliesApiClient", () => ({ autoRepliesApiClient: client }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function tab(over: Partial<AutoRepliesTabDTO> = {}, settings: Partial<AutoRepliesTabDTO["settings"]> = {}): AutoRepliesTabDTO {
  const questions = (["COD", "RETURNS", "DELIVERY", "WHERE", "HOW_TO_ORDER"] as const).map((id) => ({ id, enabled: true, keywords: [], wording: null }));
  return {
    settings: { enabled: false, greeting: { en: "Hi {name}!", hi: "नमस्ते {name}!" }, greetingOn: true, productsOn: true, questions, starterQuestions: [], version: 3, ...settings },
    questions: [
      { ...questions[0], source: "own_words", answer: null },
      { ...questions[1], source: "return_policy", answer: null },
      { ...questions[2], source: "own_words", answer: null },
      { ...questions[3], source: "address", answer: "You'll find us at Bhendi Bazaar." },
      { ...questions[4], source: "store", answer: "Order here: https://example.test" },
    ],
    preview: { text: "Hi there! Welcome to Niqab Boutique 🌙 How can we help?", buttons: [{ payload: "AR:Q:WHERE", title: "Where we are" }, { payload: "AR:TALK", title: "Talk to the shop" }] },
    hoursLine: "Mon–Sat 10 am–9 pm",
    awayLine: "We're closed now and reply from 10 am.",
    greetingDelaySeconds: 30,
    botPauseHours: 12,
    connected: { instagram: false, whatsapp: true },
    week: { answered: 34, handedOver: 6 },
    ...over,
  };
}

beforeEach(() => {
  for (const fn of Object.values(client)) fn.mockReset();
});

describe("the Auto-replies tab (ux.md state matrix)", () => {
  it("first use: off, the pre-filled greeting previewed with its buttons, and Turn on (spec R1)", async () => {
    client.save.mockResolvedValue({ tab: tab({}, { enabled: true, version: 4 }) });
    render(<AutoRepliesTab orgId="org-1" initial={tab()} />);
    expect(screen.getByText(COPY.firstUse)).toBeInTheDocument();
    expect(screen.getByText(/Welcome to Niqab Boutique/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Talk to the shop" }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: COPY.turnOn }));
    await waitFor(() => expect(client.save).toHaveBeenCalledWith("org-1", { enabled: true, version: 3 }));
    expect(await screen.findByText(COPY.week(34, 6))).toBeInTheDocument();
  });

  it("partial: a question with no answer says how to add one, and links to Shop details only when a setting answers it (spec R4, Q8)", () => {
    render(<AutoRepliesTab orgId="org-1" initial={tab()} />);
    expect(screen.getByText(COPY.add.return_policy)).toBeInTheDocument();
    expect(screen.getAllByText(COPY.add.own_words)).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: COPY.addAction })).toHaveLength(1);
    expect(screen.getByText(COPY.from.address)).toBeInTheDocument();
  });

  it("success: on, with the week's figures, the hours and the away line", () => {
    render(<AutoRepliesTab orgId="org-1" initial={tab({}, { enabled: true })} />);
    expect(screen.getByText("Answered 34 messages this week · 6 handed to you")).toBeInTheDocument();
    expect(screen.getByText(COPY.hours("Mon–Sat 10 am–9 pm"))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit in Messaging" }).getAttribute("href")).toBe("/org/org-1/shop/details/messaging#shop-hours");
    expect(screen.getByText("We're closed now and reply from 10 am.")).toBeInTheDocument();
    expect(screen.queryByText(COPY.firstUse)).toBeNull();
  });

  it("no hours: says so, and still links to Messaging settings to set them (Q16)", () => {
    render(<AutoRepliesTab orgId="org-1" initial={tab({ hoursLine: null })} />);
    expect(screen.getByText(COPY.noHours)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: COPY.editHours }).getAttribute("href")).toBe("/org/org-1/shop/details/messaging#shop-hours");
  });

  it("retryable error: a failed save says so beside the field, and Try again sends it again", async () => {
    client.timing.mockRejectedValueOnce(new ApiError("down", 500)).mockResolvedValueOnce({ tab: tab({ botPauseHours: 2 }) });
    render(<AutoRepliesTab orgId="org-1" initial={tab()} />);
    fireEvent.click(screen.getByRole("radio", { name: COPY.pause[2] }));
    expect(await screen.findByText(COPY.saveFailed)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: COPY.tryAgain }));
    await waitFor(() => expect(client.timing).toHaveBeenLastCalledWith("org-1", { botPauseHours: 2 }));
    await waitFor(() => expect(screen.queryByText(COPY.saveFailed)).toBeNull());
  });

  it("stale: a save that lost the race reloads what is stored and says so", async () => {
    client.save.mockRejectedValue(new ApiError("stale", 409));
    client.read.mockResolvedValue({ tab: tab({}, { enabled: true, version: 9 }) });
    render(<AutoRepliesTab orgId="org-1" initial={tab()} />);
    fireEvent.click(screen.getByRole("button", { name: COPY.turnOn }));
    expect(await screen.findByText(COPY.stale)).toBeInTheDocument();
    expect(screen.getByText(COPY.week(34, 6))).toBeInTheDocument();
  });

  it("not connected: asks the shop to connect Instagram or WhatsApp", () => {
    render(<AutoRepliesTab orgId="org-1" initial={tab({ connected: { instagram: false, whatsapp: false } })} />);
    expect(screen.getByText(COPY.notConnected)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: COPY.connect })).toHaveAttribute("href", "/org/org-1/channels");
  });

  it("a starter pick that lost its answer does not count against the four", () => {
    const answered = tab({ connected: { instagram: true, whatsapp: false } }, { starterQuestions: ["COD", "RETURNS", "WHERE", "DELIVERY"] });
    answered.questions = answered.questions.map((q) => ({ ...q, answer: q.id === "DELIVERY" ? null : "Yes." }));
    render(<AutoRepliesTab orgId="org-1" initial={answered} />);
    expect(screen.queryByRole("checkbox", { name: COPY.questions.DELIVERY })).toBeNull();
    expect(screen.getByRole("checkbox", { name: COPY.questions.HOW_TO_ORDER })).not.toBeDisabled();
  });

  it("refused: more than four starter questions cannot be picked (spec R8)", () => {
    const answered = tab({ connected: { instagram: true, whatsapp: false } }, { starterQuestions: ["COD", "RETURNS", "WHERE", "DELIVERY"] });
    answered.questions = answered.questions.map((q) => ({ ...q, answer: "Yes." }));
    render(<AutoRepliesTab orgId="org-1" initial={answered} />);
    expect(screen.getByText(COPY.startersTitle)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: COPY.questions.HOW_TO_ORDER })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: COPY.questions.COD })).toBeChecked();
  });

  it("refused: a greeting over 1,024 characters is not saved", () => {
    render(<AutoRepliesTab orgId="org-1" initial={tab()} />);
    const box = screen.getByRole("textbox", { name: COPY.greeting });
    fireEvent.change(box, { target: { value: "x".repeat(1_025) } });
    fireEvent.blur(box);
    expect(screen.getByText(COPY.greetingTooLong(1_024))).toBeInTheDocument();
    expect(client.save).not.toHaveBeenCalled();
  });
});

describe("saves in a row", () => {
  it("a second quick edit waits for the first and goes at the version it answered, not as a conflict", async () => {
    let release: (value: { tab: AutoRepliesTabDTO }) => void = () => undefined;
    client.save.mockImplementationOnce(() => new Promise((resolve) => (release = resolve))).mockResolvedValueOnce({ tab: tab({}, { enabled: true, version: 5 }) });
    render(<AutoRepliesTab orgId="org-1" initial={tab({ connected: { instagram: false, whatsapp: true } })} />);
    fireEvent.click(screen.getByRole("switch", { name: COPY.greeting }));
    fireEvent.click(screen.getByRole("button", { name: COPY.turnOn }));
    await waitFor(() => expect(client.save).toHaveBeenCalledTimes(1));
    release({ tab: tab({}, { greetingOn: false, version: 4 }) });
    await waitFor(() => expect(client.save).toHaveBeenCalledTimes(2));
    expect(client.save.mock.calls[1]).toEqual(["org-1", { enabled: true, version: 4 }]);
    expect(screen.queryByText(COPY.stale)).toBeNull();
  });
});

describe("Try it (D8)", () => {
  it("answers a typed hi with the greeting and its buttons, and a tapped button at once; nothing is sent", async () => {
    client.tryIt
      .mockResolvedValueOnce({ replies: [{ text: "Hi there!", buttons: [{ payload: "AR:Q:COD", title: "Cash on delivery" }] }], waitSeconds: 30, handedOver: false })
      .mockResolvedValueOnce({ replies: [{ text: "Yes, COD.", buttons: [] }], waitSeconds: null, handedOver: false });
    render(<AutoRepliesTab orgId="org-1" initial={tab()} />);
    fireEvent.click(screen.getByRole("button", { name: COPY.tryIt }));
    fireEvent.change(screen.getByRole("textbox", { name: COPY.tryItPlaceholder }), { target: { value: "hi" } });
    fireEvent.click(screen.getByRole("button", { name: COPY.tryItSend }));
    expect(await screen.findByText("Hi there!")).toBeInTheDocument();
    expect(client.tryIt).toHaveBeenCalledWith("org-1", { text: "hi", button: null, first: true, handedOver: false });
    fireEvent.click(screen.getByRole("button", { name: "Cash on delivery" }));
    expect(await screen.findByText("Yes, COD.")).toBeInTheDocument();
    expect(client.tryIt).toHaveBeenLastCalledWith("org-1", { text: null, button: "AR:Q:COD", first: false, handedOver: false });
  });
});
