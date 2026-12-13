/** Comment-to-DM's screens draw ux.md's state matrices (comment-automations unit 3; R1, R2, R9). Requests are stubbed. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { CommentRulePanel } from "@/components/automations/comment-rule-panel";
import { CommentActivitySection, ACTIVITY_SHOWN } from "@/components/automations/comment-activity-section";
import { ShopWideRuleSection } from "@/components/automations/shop-wide-rule-section";
import { CaptionKeywordHint } from "@/components/automations/caption-keyword-hint";
import { COMPOSER_COPY } from "@/components/social/social-copy";
import { useComposerCommentRule } from "@/components/automations/useCommentRule";
import { COMMENT_RULES_COPY as COPY } from "@/components/automations/comment-rules-copy";
import { ApiError } from "@/lib/api-error";
import type { CommentActivityDTO, CommentMatchDTO, CommentRuleDTO } from "@server/automations/automations.types";

const client = vi.hoisted(() => ({ activity: vi.fn(), pause: vi.fn(), resume: vi.fn(), savePost: vi.fn(), saveShopWide: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/components/automations/commentRulesApiClient", () => ({ commentRulesApiClient: client }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const rule = (over: Partial<CommentRuleDTO> = {}): CommentRuleDTO => ({
  id: "rule-1",
  postId: "post-1",
  keyword: "SHOP",
  messageTemplate: "Here's the Black nidha abaya you asked about 👇",
  paused: false,
  publicReply: false,
  publicReplyText: null,
  version: 2,
  ...over,
});

const picker = { searchPath: "/api/org/org-1/promotions/products", initial: [{ id: "p2", name: "Kaftan" }] };

beforeEach(() => {
  for (const fn of Object.values(client)) fn.mockReset();
  refresh.mockReset();
});

function Panel({ names, commentable = true, initial = null, flush }: { names: string[]; commentable?: boolean; initial?: CommentRuleDTO | null; flush?: () => Promise<{ id: string } | null> }) {
  const r = useComposerCommentRule("org-1", initial, names, flush ?? (async () => ({ id: "post-1" })), vi.fn());
  return <CommentRulePanel rule={r} commentable={commentable} productNames={names} productKey={names.join(",")} />;
}

describe("the composer panel (ux 'Composer panel')", () => {
  it("first use: folded 'On · keyword SHOP'; open shows the pre-filled DM with Buy now and See details (spec A1, R1, Q12)", () => {
    render(<Panel names={["Black nidha abaya"]} />);
    expect(screen.getByText(COPY.onLine("SHOP"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Comment-to-DM/ }));
    expect(screen.getByText("Here's the Black nidha abaya you asked about 👇")).toBeInTheDocument();
    expect(screen.getByText(COPY.buyNow)).toBeInTheDocument();
    expect(screen.getByText(COPY.seeDetails)).toBeInTheDocument();
    expect(screen.getByText(COPY.forThisPost)).toBeInTheDocument();
    expect(client.savePost).not.toHaveBeenCalled();
  });

  it("no product named: folded off, and switching on explains instead of saving", () => {
    render(<Panel names={[]} />);
    expect(screen.getByText(COPY.noProduct)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Comment-to-DM/ }));
    fireEvent.click(screen.getByRole("switch", { name: COPY.switchLabel }));
    expect(screen.getByText(COPY.noProductExplain)).toBeInTheDocument();
    expect(client.savePost).not.toHaveBeenCalled();
  });

  it("Instagram not picked: hidden", () => {
    const { container } = render(<Panel names={["Abaya"]} commentable={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("refused: a keyword with a space says one word and is not saved; a message over 1,000 is refused", async () => {
    vi.useFakeTimers();
    try {
      render(<Panel names={["Abaya"]} />);
      fireEvent.click(screen.getByRole("button", { name: /Comment-to-DM/ }));
      fireEvent.change(screen.getByLabelText(COPY.keyword), { target: { value: "SHOP NOW" } });
      expect(screen.getByText(COPY.keywordHelp)).toHaveClass("text-destructive");
      fireEvent.change(screen.getByLabelText(COPY.keyword), { target: { value: "SHOP" } });
      fireEvent.click(screen.getByRole("button", { name: COPY.editMessage }));
      fireEvent.change(screen.getByLabelText(COPY.message), { target: { value: "x".repeat(1001) } });
      expect(screen.getByText("Up to 1,000 characters.")).toBeInTheDocument();
      await act(async () => vi.advanceTimersByTimeAsync(2_000));
      expect(client.savePost).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("partial: an edited message previews live and saves against the post, flushed first, as the first save (R1, Q21)", async () => {
    const flush = vi.fn(async () => ({ id: "post-9" }));
    client.savePost.mockResolvedValue({ rule: rule({ postId: "post-9", messageTemplate: "Price in DM", version: 0 }) });
    render(<Panel names={["Abaya"]} flush={flush} />);
    fireEvent.click(screen.getByRole("button", { name: /Comment-to-DM/ }));
    fireEvent.click(screen.getByRole("button", { name: COPY.editMessage }));
    fireEvent.change(screen.getByLabelText(COPY.message), { target: { value: "Price in DM" } });
    expect(screen.getAllByText("Price in DM").length).toBeGreaterThan(1);
    await waitFor(() =>
      expect(client.savePost).toHaveBeenCalledWith("org-1", "post-9", { version: null, keyword: "SHOP", messageTemplate: "Price in DM", publicReply: false, publicReplyText: null, paused: false }),
    );
    expect(flush).toHaveBeenCalled();
  });

  it("off is a paused rule at the version shown (Q17); a 409 hands back to the page", async () => {
    const onStale = vi.fn();
    client.savePost.mockRejectedValue(new ApiError("stale", 409));
    const { result } = renderHook(() => useComposerCommentRule("org-1", rule(), ["Abaya"], async () => ({ id: "post-1" }), onStale));
    act(() => result.current.change({ paused: true }));
    await act(async () => result.current.flush());
    expect(client.savePost).toHaveBeenCalledWith("org-1", "post-1", expect.objectContaining({ paused: true, version: 2 }));
    expect(onStale).toHaveBeenCalled();
  });
});

describe("the panel's hook after review (Q17, Q21)", () => {
  it("after a 409 the page's newer rule replaces what is held, and the next edit saves at its version", async () => {
    client.savePost.mockRejectedValueOnce(new ApiError("stale", 409)).mockResolvedValueOnce({ rule: rule({ keyword: "PRICE", version: 6 }) });
    const onStale = vi.fn();
    const { result, rerender } = renderHook(({ initial }) => useComposerCommentRule("org-1", initial, ["Abaya"], async () => ({ id: "post-1" }), onStale), {
      initialProps: { initial: rule() },
    });
    act(() => result.current.change({ keyword: "DEAL" }));
    await act(async () => void (await result.current.flush()));
    expect(onStale).toHaveBeenCalled();
    rerender({ initial: rule({ paused: true, version: 5 }) });
    expect(result.current.settings).toMatchObject({ keyword: "SHOP", paused: true });
    act(() => result.current.change({ keyword: "PRICE" }));
    await act(async () => void (await result.current.flush()));
    expect(client.savePost).toHaveBeenLastCalledWith("org-1", "post-1", expect.objectContaining({ keyword: "PRICE", paused: true, version: 5 }));
  });

  it("flush is false while an edit is refused, so Schedule waits for it", async () => {
    const { result } = renderHook(() => useComposerCommentRule("org-1", null, ["Abaya"], async () => ({ id: "post-1" }), vi.fn()));
    act(() => result.current.change({ paused: true, keyword: "SHOP NOW" }));
    let ok = true;
    await act(async () => void (ok = await result.current.flush()));
    expect(ok).toBe(false);
    expect(client.savePost).not.toHaveBeenCalled();
  });

  it("default words follow the post's products; the shop's own words stay", () => {
    const { result, rerender } = renderHook(({ names }) => useComposerCommentRule("org-1", rule(), names, async () => ({ id: "post-1" }), vi.fn()), {
      initialProps: { names: ["Black nidha abaya"] },
    });
    rerender({ names: ["Pearl hijab"] });
    expect(result.current.settings.messageTemplate).toBe("Here's the Pearl hijab you asked about 👇");
    act(() => result.current.change({ messageTemplate: "My words" }));
    rerender({ names: ["Abaya", "Hijab"] });
    expect(result.current.settings.messageTemplate).toBe("My words");
  });
});

const match = (i: number, over: Partial<CommentMatchDTO> = {}): CommentMatchDTO => ({
  id: `m-${i}`,
  outcome: "SENT",
  reason: null,
  at: new Date().toISOString(),
  personName: null,
  personHandle: `buyer${i}`,
  comment: "shop 🙏",
  conversationId: `c-${i}`,
  dmState: "SENT",
  ...over,
});
const activity = (over: Partial<CommentActivityDTO> = {}): CommentActivityDTO => ({ rule: rule(), sentToday: 12, sentTotal: 48, answering: 0, matches: [], ...over });

describe("the post's activity (ux 'Post activity')", () => {
  const draw = (a: CommentActivityDTO) => render(<CommentActivitySection orgId="org-1" postId="post-1" activity={a} productNames={["Abaya"]} />);

  it("empty: no matching comments yet", () => {
    draw(activity({ sentToday: 0, sentTotal: 0 }));
    expect(screen.getByText(COPY.empty)).toBeInTheDocument();
  });

  it("success: counts and each match with its outcome, opening its conversation (R9, Q11; spec A5)", () => {
    draw(activity({ matches: [match(1, { personHandle: "ayesha" }), match(2, { outcome: "REPEAT", personHandle: "zara" }), match(3, { outcome: "TOO_LATE", personHandle: "rm", conversationId: null })] }));
    expect(screen.getByText(COPY.counts(12, 48))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "@ayesha · ‘shop 🙏’ · DM sent" })).toHaveAttribute("href", "/org/org-1/inbox/c-1");
    expect(screen.getByText("@zara · ‘shop 🙏’ · Already sent to them")).toBeInTheDocument();
    expect(screen.getByText("@rm · ‘shop 🙏’ · Too late · over 7 days")).toBeInTheDocument();
  });

  it("paused: amber Paused and Resume at the version shown (spec A4)", async () => {
    client.resume.mockResolvedValue({ rule: rule({ version: 4 }) });
    draw(activity({ rule: rule({ paused: true, version: 3 }) }));
    expect(screen.getByText(COPY.paused)).toBeInTheDocument();
    expect(screen.getByText(COPY.pausedLine)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: COPY.resume }));
    await waitFor(() => expect(client.resume).toHaveBeenCalledWith("org-1", "rule-1", 3));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("rate limited: answering n comments", () => {
    draw(activity({ answering: 40 }));
    expect(screen.getByText(COPY.answering(40))).toBeInTheDocument();
  });

  it("many items: the last 20, then See all", () => {
    draw(activity({ matches: Array.from({ length: 50 }, (_, i) => match(i)) }));
    expect(screen.getAllByRole("listitem")).toHaveLength(ACTIVITY_SHOWN);
    fireEvent.click(screen.getByRole("button", { name: COPY.seeAll }));
    expect(screen.getAllByRole("listitem")).toHaveLength(50);
  });

  it("nothing left to send: the row says why and the message is open to edit (journey 5, R8)", () => {
    draw(activity({ matches: [match(1, { outcome: "NOTHING_TO_SEND", dmState: null })] }));
    expect(screen.getByText(/Nothing sent · the products in this DM are no longer sold/)).toBeInTheDocument();
    expect(screen.getByLabelText(COPY.keyword)).toBeInTheDocument();
  });
});

describe("the shop-wide rule (ux journey 4)", () => {
  it("off until turned on; on makes the one rule with the offered words (spec A3, R2, Q22)", async () => {
    client.saveShopWide.mockResolvedValue({ rule: rule({ postId: null, messageTemplate: "Here's our shop 👇 https://shop.test", version: 0 }) });
    render(<ShopWideRuleSection orgId="org-1" initial={{ rule: null, suggested: "Here's our shop 👇 https://shop.test", products: [] }} picker={picker} />);
    expect(screen.getByText(COPY.shopWideLine)).toBeInTheDocument();
    expect(screen.queryByLabelText(COPY.keyword)).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: COPY.shopWideTitle }));
    expect(screen.getByLabelText(COPY.keyword)).toHaveValue("SHOP");
    await waitFor(() =>
      expect(client.saveShopWide).toHaveBeenCalledWith("org-1", { version: null, keyword: "SHOP", messageTemplate: "Here's our shop 👇 https://shop.test", publicReply: false, publicReplyText: null, paused: false, productIds: [] }),
    );
  });

  it("its own products: picked from the shop's, saved with its words; removing one saves again (ux journey 4, Q24)", async () => {
    const saved = rule({ postId: null, messageTemplate: "Our pick 👇", version: 3 });
    client.saveShopWide.mockResolvedValue({ rule: { ...saved, version: 4 } });
    render(<ShopWideRuleSection orgId="org-1" initial={{ rule: saved, suggested: saved.messageTemplate, products: [{ id: "p1", name: "Abaya" }] }} picker={picker} />);
    expect(screen.getByText(COPY.shopWideProducts)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: COMPOSER_COPY.removeProduct("Abaya") }));
    await waitFor(() => expect(client.saveShopWide).toHaveBeenCalledWith("org-1", expect.objectContaining({ version: 3, messageTemplate: "Our pick 👇", productIds: [] })));
    fireEvent.click(screen.getByRole("button", { name: COMPOSER_COPY.addProducts }));
    fireEvent.click(await screen.findByLabelText("Kaftan"));
    await waitFor(() => expect(client.saveShopWide).toHaveBeenLastCalledWith("org-1", expect.objectContaining({ version: 4, productIds: ["p2"] })));
  });

  it("a page read after its own save keeps the pick; a newer one after a 409 replaces it (Q24)", async () => {
    const saved = rule({ postId: null, version: 3 });
    client.saveShopWide.mockResolvedValue({ rule: { ...saved, version: 4 } });
    const shown = (products: Array<{ id: string; name: string }>, version: number) => (
      <ShopWideRuleSection orgId="org-1" initial={{ rule: { ...saved, version }, suggested: saved.messageTemplate, products }} picker={picker} />
    );
    const { rerender } = render(shown([{ id: "p1", name: "Abaya" }], 3));
    fireEvent.click(screen.getByRole("button", { name: COMPOSER_COPY.removeProduct("Abaya") }));
    await waitFor(() => expect(client.saveShopWide).toHaveBeenCalledTimes(1));
    // The refresh that follows its own save still carries the old pick: what the shop holds stays.
    rerender(shown([{ id: "p1", name: "Abaya" }], 4));
    expect(screen.queryByRole("button", { name: COMPOSER_COPY.removeProduct("Abaya") })).toBeNull();
    rerender(shown([{ id: "p3", name: "Kurta" }], 6));
    expect(screen.getByRole("button", { name: COMPOSER_COPY.removeProduct("Kurta") })).toBeInTheDocument();
  });

  it("none picked says its DM carries the shop's link (ux journey 4)", () => {
    render(<ShopWideRuleSection orgId="org-1" initial={{ rule: rule({ postId: null }), suggested: "x", products: [] }} picker={picker} />);
    expect(screen.getByText(COPY.shopWideNoProducts)).toBeInTheDocument();
  });
});

describe("the caption helper (ux journey 1)", () => {
  it("offers 'Comment SHOP for the link' while the rule is on and the caption doesn't say it; adding appends it", () => {
    const onAdd = vi.fn();
    const { rerender, container } = render(<CaptionKeywordHint caption="New in 🌙" keyword="SHOP" on onAdd={onAdd} />);
    fireEvent.click(screen.getByRole("button", { name: COPY.addToCaption("SHOP") }));
    expect(onAdd).toHaveBeenCalledWith("New in 🌙\n\nComment SHOP for the link");
    rerender(<CaptionKeywordHint caption="" keyword="SHOP" on onAdd={onAdd} />);
    fireEvent.click(screen.getByRole("button", { name: COPY.addToCaption("SHOP") }));
    expect(onAdd).toHaveBeenLastCalledWith("Comment SHOP for the link");
    rerender(<CaptionKeywordHint caption="Comment shop 👇 for the link" keyword="SHOP" on onAdd={onAdd} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<CaptionKeywordHint caption="New in" keyword="SHOP" on={false} onAdd={onAdd} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<CaptionKeywordHint caption="New in" keyword="SHOP NOW" on onAdd={onAdd} />);
    expect(container).toBeEmptyDOMElement();
  });
});
