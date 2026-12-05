/** The Inbox's daily strip and the Auto-replies switch draw product-answers ux.md (unit 3; spec A5, R7). */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProductQuestionsStrip } from "@/components/inbox/product-questions-strip";
import { INBOX_COPY } from "@/components/inbox/inbox-copy";
import { AutoRepliesTab } from "@/components/inbox/auto-replies-tab";
import { AUTO_REPLIES_COPY } from "@/components/inbox/auto-replies-copy";
import { ROUTES } from "@server/shared/routes";
import type { AutoRepliesTabDTO } from "@server/automations/auto-replies.types";

const client = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), timing: vi.fn(), tryIt: vi.fn() }));
vi.mock("@/components/inbox/autoRepliesApiClient", () => ({ autoRepliesApiClient: client }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("the daily strip (ux.md state matrix)", () => {
  it("success: yesterday's questions, answered and need you, the last opening those chats (spec A5)", () => {
    render(<ProductQuestionsStrip orgId="o1" strip={{ day: "2026-12-03", questions: 18, answered: 15, needYou: 3 }} />);
    expect(screen.getByText(INBOX_COPY.productStrip.questions(18), { exact: false })).toBeInTheDocument();
    expect(screen.getByText(INBOX_COPY.productStrip.answered(15), { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: INBOX_COPY.productStrip.needYou(3) })).toHaveAttribute("href", ROUTES.org.inboxProductQuestions("o1"));
  });

  it("all answered: says so, with nothing to open", () => {
    render(<ProductQuestionsStrip orgId="o1" strip={{ day: "2026-12-03", questions: 4, answered: 4, needYou: 0 }} />);
    expect(screen.getByText(INBOX_COPY.productStrip.allAnswered, { exact: false })).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("first use and off: hidden", () => {
    const { container } = render(<ProductQuestionsStrip orgId="o1" strip={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the Answer product questions switch", () => {
  it("shows the part's state and saves only that part", async () => {
    const questions = (["COD", "RETURNS", "DELIVERY", "WHERE", "HOW_TO_ORDER"] as const).map((id) => ({ id, enabled: true, keywords: [], wording: null }));
    const tab: AutoRepliesTabDTO = {
      settings: { enabled: true, greeting: { en: "Hi", hi: "नमस्ते" }, greetingOn: true, productsOn: true, questions, starterQuestions: [], version: 3 },
      questions: questions.map((q) => ({ ...q, source: "own_words", answer: null })),
      preview: { text: "Hi", buttons: [] },
      hoursLine: null,
      awayLine: null,
      greetingDelaySeconds: 30,
      botPauseHours: 12,
      connected: { instagram: false, whatsapp: true },
      week: { answered: 0, handedOver: 0 },
    };
    client.save.mockResolvedValue({ tab: { ...tab, settings: { ...tab.settings, productsOn: false, version: 4 } } });
    render(<AutoRepliesTab orgId="o1" initial={tab} />);
    expect(screen.getByText(AUTO_REPLIES_COPY.productsLine)).toBeInTheDocument();
    const toggle = screen.getByRole("switch", { name: AUTO_REPLIES_COPY.productsTitle });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    await waitFor(() => expect(client.save).toHaveBeenCalledWith("o1", { parts: { products: { enabled: false } }, version: 3 }));
    await waitFor(() => expect(screen.getByRole("switch", { name: AUTO_REPLIES_COPY.productsTitle })).not.toBeChecked());
  });
});
