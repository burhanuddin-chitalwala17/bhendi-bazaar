/**
 * bulk-photo-drop U6 on screen: B4 the queue, B5 the question card across products, B6 a price for a selection, B7 put a
 * selection on sale, B8 close, B9 the line, and Back to batch. The batch's routes are stubbed; the server's own rules are
 * pinned in tests/integration/listing-batch-answers.test.ts. Names carry the A id.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBatchStore, memoryBatchBackend } from "@/lib/offline/batch-store";
import { ApiError } from "@/lib/api-error";
import type { BatchQuestionCardDTO, BatchRowDTO, ListingBatchDTO } from "@server/listing/bulk/batch.types";

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  usePathname: () => "/org/org-1/products/photos",
  useSearchParams: () => new URLSearchParams(),
}));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toasts }));
vi.mock("@/hooks/core/useMediaQuery", async (actual) => ({
  ...(await actual<typeof import("@/hooks/core/useMediaQuery")>()),
  useIsTabletUp: () => true,
}));
vi.mock("@/hooks/core/useOnline", () => ({ useOnline: () => true }));

const api = {
  start: vi.fn(), current: vi.fn(), registerPhotos: vi.fn(), reportPhoto: vi.fn(), sort: vi.fn(), sortMyself: vi.fn(),
  saveGroups: vi.fn(), make: vi.fn(), close: vi.fn(), retrySuggestion: vi.fn(), applyAnswer: vi.fn(), skipAnswer: vi.fn(),
  readAnswer: vi.fn(), undoAnswer: vi.fn(), setValues: vi.fn(), putOnSale: vi.fn(), salePreview: vi.fn(),
};
vi.mock("@/components/listing/bulk/batchApiClient", () => ({ batchApiClient: api }));
if (!URL.createObjectURL) URL.createObjectURL = () => "blob:x";
if (!URL.revokeObjectURL) URL.revokeObjectURL = () => undefined;
Element.prototype.scrollIntoView = vi.fn();

const { BatchScreen } = await import("@/components/listing/bulk/BatchScreen");
const { BatchUploadProvider } = await import("@/components/listing/bulk/BatchUploadProvider");
const { ShopPlanProvider } = await import("@/components/subscriptions/plan-context");
const { ALL_ON } = await import("@server/subscriptions/feature-access.types");
const { rowWords, noSuggestionBanner, readyIds } = await import("@/components/listing/bulk/queue-rows");
const { readAmount, defaultTicked } = await import("@/components/listing/bulk/amounts");
const { batchLineText } = await import("@/components/listing/bulk/batch-line");
const { backFromBatch, batchRowHref } = await import("@/components/listing/bulk/batch-links");
const { useAdoptedVersions } = await import("@/components/listing/bulk/useAdoptedVersions");

const START = new Date("2026-12-20T05:00:00Z");
const NOW = Date.now();

let seq = 0;
function row(name: string, over: { state?: BatchRowDTO["state"]; missing?: BatchRowDTO["missing"]; suggestion?: BatchRowDTO["group"]["suggestion"]; reason?: string | null; price?: number | null; version?: number; id?: string; queued?: Date | null; started?: Date | null } = {}): BatchRowDTO {
  const id = over.id ?? `p${(seq += 1)}`;
  return {
    group: {
      id: `g-${id}`, position: 0, label: name, notSure: false, familyKey: null, colours: {}, photoAssetIds: [], productId: id,
      suggestion: over.suggestion ?? "DONE", suggestionReason: over.reason ?? null, suggestionQueuedAt: over.queued ?? null, suggestionStartedAt: over.started ?? null,
    },
    product: { id, name: name || null, thumbnail: null, price: over.price ?? null, version: over.version ?? 2, onSale: over.state === "onSale", missing: over.missing ?? [] },
    state: over.state ?? "ready",
    missing: over.missing ?? [],
    questions: [],
  };
}
const queue = (rows: BatchRowDTO[], over: Partial<ListingBatchDTO> = {}): ListingBatchDTO => {
  const count = (...s: string[]) => rows.filter((r) => s.includes(r.state)).length;
  return {
    id: "b1", state: "QUEUE", version: 9, startedAt: START, photosPicked: 9, photos: [], sort: { requestedAt: null, startedAt: null, failedReason: null, attempts: 1 },
    rows, summary: { products: rows.length, ready: count("ready"), needs: count("needs"), writing: count("waiting", "writing"), onSale: count("onSale") },
    questionCards: [], valueCards: [], lastApply: null, finished: false, closeRequested: false, ...over,
  };
};
const fabric = (products: BatchRowDTO[]): BatchQuestionCardDTO => ({
  key: "fabric", label: "Fabric", answer: "choice", unit: null, askedBy: ["store"],
  options: [{ key: "cotton", label: "Cotton" }, { key: "silk", label: "Silk" }],
  products: products.map((r) => ({ productId: r.product!.id, name: r.product!.name, version: r.product!.version })),
});

let store = createBatchStore(memoryBatchBackend());
function renderScreen(initial: ListingBatchDTO | null, extra: { locations?: Array<{ id: string; name: string }>; scrollTo?: string | null } = {}) {
  return render(
    <ShopPlanProvider shop="Noor" features={ALL_ON}>
      <BatchUploadProvider orgId="org-1" orgCode="NOOR" store={store}>
        <BatchScreen orgId="org-1" initial={initial} locations={extra.locations ?? []} scrollTo={extra.scrollTo ?? null} />
      </BatchUploadProvider>
    </ShopPlanProvider>,
  );
}

beforeEach(() => {
  seq = 0;
  Object.values(api).forEach((fn) => fn.mockReset());
  toasts.success.mockReset();
  nav.push.mockReset();
  store = createBatchStore(memoryBatchBackend());
  api.current.mockResolvedValue({ unchanged: true, version: 9 });
});

describe("B4 the queue (A5)", () => {
  it("the summary counts equal the row states, in the deck's words (A5)", async () => {
    const rows = [row("Kurta", { state: "ready" }), row("Dupatta", { state: "ready" }), row("Potli", { state: "needs", missing: ["price", "stock"] }), row("Saree", { state: "writing", suggestion: "WRITING" }), row("Palazzo", { state: "waiting", suggestion: "WAITING" })];
    renderScreen(queue(rows));
    expect(await screen.findByText("Batch of 20 Dec · 5 products")).toBeInTheDocument();
    expect(screen.getByText("2 ready · 1 need something · 2 writing")).toBeInTheDocument();
    const list = screen.getAllByRole("list", { name: "Products in this batch" })[0]!;
    expect(within(list).getAllByText("Ready")).toHaveLength(2);
    expect(within(list).getByText("Needs 2 · Price, Stock")).toBeInTheDocument();
    expect(within(list).getByText("Writing…")).toBeInTheDocument();
    expect(within(list).getByText("Waiting")).toBeInTheDocument();
  });

  it("a row whose suggestion failed says so with Try again, and a limit reads No suggestion with the banner (R11, R12)", async () => {
    api.retrySuggestion.mockResolvedValue({ suggestion: "DONE", reason: null });
    const rows = [
      row("Kurta", { state: "needs", missing: ["price"], suggestion: "FAILED", reason: "ERROR" }),
      row("Bag", { state: "needs", missing: ["price"], suggestion: "NONE", reason: "SHOP_MONTH" }),
      row("Shawl", { state: "needs", missing: ["price"], suggestion: "NONE", reason: "SHOP_MONTH" }),
    ];
    renderScreen(queue(rows));
    const list = (await screen.findAllByRole("list", { name: "Products in this batch" }))[0]!;
    expect(within(list).getByText("Write it yourself · we couldn't")).toBeInTheDocument();
    expect(within(list).getAllByText("No suggestion")).toHaveLength(2);
    expect(screen.getByText(/2 have no suggestion: this month's suggestions are used — more from 1 \w+\. Their questions still work\./)).toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.retrySuggestion).toHaveBeenCalledWith("org-1", "b1", "g-p1", expect.stringMatching(/[0-9a-f-]{36}/)));
  });

  it("rows say Still writing past two minutes and Waiting with an age past five (B4 Slow, Stale)", () => {
    const writing = row("A", { state: "writing", suggestion: "WRITING", started: new Date(NOW - 3 * 60_000) });
    const waiting = row("B", { state: "waiting", suggestion: "WAITING", queued: new Date(NOW - 7 * 60_000) });
    expect(rowWords(writing, NOW).label).toBe("Still writing…");
    expect(rowWords(row("A2", { state: "writing", suggestion: "WRITING", started: new Date(NOW - 30_000) }), NOW).label).toBe("Writing…");
    expect(rowWords(waiting, NOW).label).toBe("Waiting · 7 minutes");
    expect(rowWords(row("C", { state: "waiting", suggestion: "WAITING", queued: new Date(NOW - 60_000) }), NOW).label).toBe("Waiting");
    expect(noSuggestionBanner([row("x")])).toBeNull();
    expect(readyIds([row("r1", { id: "r1" }), row("n", { state: "needs", missing: ["price"], id: "n1" })])).toEqual(["r1"]);
  });

  it("twenty rows show the filter chips, and Needs something narrows the list (B4 Many items)", async () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(`P${i}`, i < 4 ? { state: "needs", missing: ["price"] } : { state: "ready" }));
    renderScreen(queue(rows));
    fireEvent.click(await screen.findByRole("button", { name: "Needs something" }));
    expect(within(screen.getAllByRole("list", { name: "Products in this batch" })[0]!).getAllByRole("listitem")).toHaveLength(4);
  });

  it("the batch finishing leaves 'All done' with a way back (B4 Empty, R13)", async () => {
    renderScreen(queue([row("Kurta", { state: "onSale" })], { finished: true }));
    expect(await screen.findByText("All done — this batch is finished.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to products" }).getAttribute("href")).toBe("/org/org-1/products");
  });

  it("making shows the status until the first draft, then the queue (A5, B4 Loading)", async () => {
    renderScreen(queue([], { state: "MAKING" }));
    expect(await screen.findByText("Your drafts are being made")).toBeInTheDocument();
  });

  it("the last product going on sale shows All done, not the pick screen (B4 Empty, B7)", async () => {
    api.putOnSale.mockResolvedValue({ onSale: 1, missing: 0, failed: 0, finished: true, state: "FINISHED", version: 11, products: [{ productId: "p1", name: "A", status: "onSale", version: 3 }] });
    renderScreen(queue([row("A")]));
    fireEvent.click(await screen.findByRole("button", { name: "Put ready ones on sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Put 1 on sale" }));
    api.current.mockResolvedValue({ batch: null });
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Put 1 on sale" }));
    expect(await screen.findByText("All done — this batch is finished.")).toBeInTheDocument();
    expect(screen.queryByText("Choose photos")).not.toBeInTheDocument();
  });

  it("a changed batch is read again when the shop comes back to the tab, in full (D6)", async () => {
    api.current.mockResolvedValue({ batch: queue([row("Kurta")]) });
    renderScreen(queue([row("Kurta")]));
    await screen.findByText("Batch of 20 Dec · 1 product");
    api.current.mockClear();
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(api.current).toHaveBeenCalledWith("org-1", undefined));
  });
});

describe("B5 one answer for many (A6)", () => {
  const five = () => ["Kurta 1", "Kurta 2", "Kurta 3", "Kurta 4", "Palazzo"].map((n) => row(n, { state: "needs", missing: ["price"] }));

  it("asks once for five, Apply to these 4 with one unticked changes four, and Undo restores them (A6)", async () => {
    const rows = five();
    const batch = queue(rows, { questionCards: [fabric(rows)] });
    api.applyAnswer.mockResolvedValue({ answerId: "ans1", applied: 4, version: 10, products: rows.slice(0, 4).map((r) => ({ productId: r.product!.id, name: r.product!.name, status: "applied", version: 3 })) });
    api.undoAnswer.mockResolvedValue({ answerId: "ans1", undone: 4, version: 11, products: [] });
    api.current.mockResolvedValue({ batch: { ...batch, version: 10, lastApply: { id: "ans1", factKey: "fabric", answer: "cotton", changed: 4, createdAt: new Date() } } });
    renderScreen(batch);
    expect(await screen.findByText("Fabric — asked of 5 products")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Palazzo" }));
    fireEvent.click(screen.getByRole("button", { name: "Cotton" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply to these 4" }));
    await waitFor(() => expect(api.applyAnswer).toHaveBeenCalledTimes(1));
    const [, , factKey, answer, products] = api.applyAnswer.mock.calls[0]!;
    expect([factKey, answer]).toEqual(["fabric", "cotton"]);
    expect(products.map((p: { productId: string }) => p.productId)).toEqual(["p1", "p2", "p3", "p4"]);
    expect(await screen.findByText("Fabric: Cotton — changed 4 products")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(api.undoAnswer).toHaveBeenCalledWith("org-1", "b1", "ans1", expect.any(Number)));
    expect(await screen.findByText("Undone — 4 products back as they were.")).toBeInTheDocument();
  });

  it("Apply with no answer, or nothing ticked, says what to do and sends nothing (B5 Empty)", async () => {
    const rows = five();
    renderScreen(queue(rows, { questionCards: [fabric(rows)] }));
    fireEvent.click(await screen.findByRole("button", { name: "Apply to these 5" }));
    expect(screen.getByText("Pick an answer first.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cotton" }));
    for (const r of rows) fireEvent.click(screen.getByRole("checkbox", { name: r.product!.name! }));
    fireEvent.click(screen.getByRole("button", { name: "Apply to these 0" }));
    expect(screen.getByText("Tick at least one product.")).toBeInTheDocument();
    expect(api.applyAnswer).not.toHaveBeenCalled();
  });

  it("a product changed elsewhere is named and the others still change (B5 Refused)", async () => {
    const rows = five();
    api.applyAnswer.mockResolvedValue({
      answerId: "a2", applied: 4, version: 10,
      products: [...rows.slice(0, 4).map((r) => ({ productId: r.product!.id, name: r.product!.name, status: "applied", version: 3 })), { productId: "p5", name: "Palazzo", status: "refused", reason: "changed" }],
    });
    renderScreen(queue(rows, { questionCards: [fabric(rows)] }));
    fireEvent.click(await screen.findByRole("button", { name: "Silk" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply to these 5" }));
    expect(await screen.findByText("Not applied to Palazzo: it was changed on another device.")).toBeInTheDocument();
  });

  it("a failed apply says so and changes nothing on screen (B5 Retryable error)", async () => {
    const rows = five();
    api.applyAnswer.mockRejectedValue(new ApiError("Server error", 500));
    renderScreen(queue(rows, { questionCards: [fabric(rows)] }));
    fireEvent.click(await screen.findByRole("button", { name: "Silk" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply to these 5" }));
    expect(await screen.findByText("Couldn't save that answer just now. Try again.")).toBeInTheDocument();
  });

  it("Not sure writes nothing and takes the card off for these products (B5 Success)", async () => {
    const rows = five();
    api.skipAnswer.mockResolvedValue({ version: 10 });
    renderScreen(queue(rows, { questionCards: [fabric(rows)] }));
    fireEvent.click(await screen.findByRole("button", { name: "Not sure" }));
    await waitFor(() => expect(api.skipAnswer).toHaveBeenCalledWith("org-1", "b1", "fabric", ["p1", "p2", "p3", "p4", "p5"], expect.any(Number)));
    expect(api.applyAnswer).not.toHaveBeenCalled();
  });

  it("Other is read into one of the answers, and a miss says to pick one (B5 Terminal error)", async () => {
    const rows = five();
    api.readAnswer.mockResolvedValueOnce({ match: null }).mockResolvedValueOnce({ match: { key: "silk", label: "Silk" } });
    renderScreen(queue(rows, { questionCards: [fabric(rows)] }));
    fireEvent.click(await screen.findByRole("button", { name: "Other" }));
    fireEvent.change(screen.getByLabelText("Type your answer"), { target: { value: "banana" } });
    fireEvent.click(screen.getByRole("button", { name: "Use this answer" }));
    expect(await screen.findByText("We couldn't match that to Fabric. Pick one of these, or say it another way.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Type your answer"), { target: { value: "sattin" } });
    fireEvent.click(screen.getByRole("button", { name: "Use this answer" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Silk" })).toHaveAttribute("aria-pressed", "true"));
  });

  it("more than three cards show three and More questions (B5 Many items)", async () => {
    const rows = five();
    const cards = ["fabric", "pattern", "sleeve", "neck"].map((key) => ({ ...fabric(rows), key, label: key }));
    renderScreen(queue(rows, { questionCards: cards }));
    expect(await screen.findByRole("button", { name: "More questions (1)" })).toBeInTheDocument();
    expect(screen.queryByText("neck — asked of 5 products")).not.toBeInTheDocument();
  });
});

describe("B6 one price for the colours (A7)", () => {
  const three = () => ["Green", "Blue", "Maroon"].map((n) => row(`Kurta ${n}`, { state: "needs", missing: ["price"], version: 4 }));
  const priceCard = (rows: BatchRowDTO[]) => ({ field: "price" as const, products: rows.map((r) => ({ productId: r.product!.id, name: r.product!.name, version: r.product!.version, familyKey: "kurta" })) });

  it("reads the price back and saves it only after Yes, and nothing is put on sale (A7)", async () => {
    const rows = three();
    api.setValues.mockResolvedValue({ status: "done", field: "price", applied: 3, version: 10, products: rows.map((r) => ({ productId: r.product!.id, name: r.product!.name, status: "applied", version: 5 })) });
    renderScreen(queue(rows, { valueCards: [priceCard(rows)] }));
    fireEvent.click(await screen.findByRole("button", { name: "Same price for all" }));
    fireEvent.change(screen.getByLabelText("Price in rupees"), { target: { value: "899" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(await screen.findByText("₹899 each for Kurta Green, Kurta Blue and Kurta Maroon?")).toBeInTheDocument();
    expect(api.setValues).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Yes, ₹899 each" }));
    await waitFor(() => expect(api.setValues).toHaveBeenCalledTimes(1));
    expect(api.setValues.mock.calls[0]![2]).toMatchObject({ field: "price", amount: 899, products: [{ productId: "p1", seenVersion: 4 }, { productId: "p2", seenVersion: 4 }, { productId: "p3", seenVersion: 4 }] });
    expect(api.putOnSale).not.toHaveBeenCalled();
    expect(await screen.findByText("₹899 set on 3.")).toBeInTheDocument();
  });

  it("an empty or unreadable price says how to type it and sends nothing (B6 Empty, Terminal error)", async () => {
    const rows = three();
    renderScreen(queue(rows, { valueCards: [priceCard(rows)] }));
    fireEvent.click(await screen.findByRole("button", { name: "Same price for all" }));
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByText("Type the price in rupees, like 899.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Price in rupees"), { target: { value: "ninety" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByText("We couldn't read this price. Type it in rupees, like 899.")).toBeInTheDocument();
    expect(api.setValues).not.toHaveBeenCalled();
  });

  it("an unusual price asks again, and typing it again goes through (B6 Refused, programme Q18)", async () => {
    const rows = three();
    api.setValues
      .mockResolvedValueOnce({ status: "unusual", field: "price", category: "Kurtas" })
      .mockResolvedValueOnce({ status: "done", field: "price", applied: 3, version: 10, products: rows.map((r) => ({ productId: r.product!.id, name: r.product!.name, status: "applied", version: 5 })) });
    renderScreen(queue(rows, { valueCards: [priceCard(rows)] }));
    fireEvent.click(await screen.findByRole("button", { name: "Same price for all" }));
    fireEvent.change(screen.getByLabelText("Price in rupees"), { target: { value: "89900" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Yes, ₹89,900 each$/ }));
    expect(await screen.findByText("₹89,900 is unusual for Kurtas. Type it again to be sure.")).toBeInTheDocument();
    // No one-tap Yes on the warning: typing the amount again is the way on.
    expect(screen.queryByRole("button", { name: /^Yes, ₹89,900 each$/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Type again" }));
    fireEvent.click(await screen.findByRole("button", { name: "Same price for all" }));
    fireEvent.change(screen.getByLabelText("Price in rupees"), { target: { value: "89900" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Yes, ₹89,900 each$/ }));
    await waitFor(() => expect(api.setValues).toHaveBeenCalledTimes(2));
  });

  it("a product changed elsewhere is named in the result (B6 Partial)", async () => {
    const rows = three();
    api.setValues.mockResolvedValue({ status: "done", field: "price", applied: 2, version: 10, products: [
      { productId: "p1", name: "Kurta Green", status: "applied", version: 5 }, { productId: "p2", name: "Kurta Blue", status: "applied", version: 5 },
      { productId: "p3", name: "Kurta Maroon", status: "refused", reason: "changed" },
    ] });
    renderScreen(queue(rows, { valueCards: [priceCard(rows)] }));
    fireEvent.click(await screen.findByRole("button", { name: "Same price for all" }));
    fireEvent.change(screen.getByLabelText("Price in rupees"), { target: { value: "899" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(await screen.findByRole("button", { name: "Yes, ₹899 each" }));
    expect(await screen.findByText("Not on Kurta Maroon: it was changed on another device.")).toBeInTheDocument();
  });

  it("a save that failed says Try again and keeps the plan (B6 Retryable error)", async () => {
    const rows = three();
    api.setValues.mockRejectedValue(new ApiError("Server error", 500));
    renderScreen(queue(rows, { valueCards: [priceCard(rows)] }));
    fireEvent.click(await screen.findByRole("button", { name: "Same price for all" }));
    fireEvent.change(screen.getByLabelText("Price in rupees"), { target: { value: "899" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(await screen.findByRole("button", { name: "Yes, ₹899 each" }));
    expect(await screen.findByText("Couldn't save the price just now. Try again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Yes, ₹899 each" })).toBeInTheDocument();
  });

  it("a shop with several places is asked where stock is kept before it can review (R8)", async () => {
    const rows = three();
    renderScreen(queue(rows, { valueCards: [{ ...priceCard(rows), field: "stock" }] }), { locations: [{ id: "l1", name: "Shop" }, { id: "l2", name: "Godown" }] });
    fireEvent.click(await screen.findByRole("button", { name: "Same for all" }));
    fireEvent.change(screen.getByLabelText("Stock for each"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getAllByText("Where are they kept?").length).toBeGreaterThan(1);
    expect(api.setValues).not.toHaveBeenCalled();
  });
});

describe("B7 put a selection on sale (A8)", () => {
  const nine = () => [
    ...Array.from({ length: 6 }, (_, i) => row(`Ready ${i}`, { state: "ready" })),
    ...Array.from({ length: 3 }, (_, i) => row(`Needs ${i}`, { state: "needs", missing: ["price"] })),
  ];

  it("Put ready ones ticks the six, the sheet counts them and says three stay, and the result says 6 on sale · 3 still need something (A8)", async () => {
    const rows = nine();
    const batch = queue(rows);
    api.putOnSale.mockResolvedValue({
      onSale: 6, missing: 3, failed: 0, finished: false, state: "QUEUE", version: 10,
      products: [...rows.slice(0, 6).map((r) => ({ productId: r.product!.id, name: r.product!.name, status: "onSale", version: 3 })), ...rows.slice(6).map((r) => ({ productId: r.product!.id, name: r.product!.name, status: "missing", missing: ["price"] }))],
    });
    renderScreen(batch);
    fireEvent.click(await screen.findByRole("button", { name: "Put ready ones on sale" }));
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select Needs 0" })[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Put 7 on sale" }));
    expect(await screen.findByText("Put 6 products on sale?")).toBeInTheDocument();
    expect(screen.getByText("Each goes on sale on Bhendi-Bazaar.Com, and on the marketplaces it's ready for.")).toBeInTheDocument();
    expect(screen.getByText("Bhendi-Bazaar.Com · 6 products")).toBeInTheDocument();
    expect(screen.getByText("1 that still need something stay in the queue.")).toBeInTheDocument();
    expect(screen.queryByText(/Amazon/)).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Put 6 on sale" }));
    await waitFor(() => expect(api.putOnSale).toHaveBeenCalledTimes(1));
    expect(api.putOnSale.mock.calls[0]![2]).toHaveLength(6);
    expect(await screen.findByText("6 on sale · 3 still need something")).toBeInTheDocument();
    expect(screen.getByText("They're on Bhendi-Bazaar.Com now.")).toBeInTheDocument();
    expect(screen.queryByText(/Marketplaces are being sent/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Finish the other 3" })).toBeInTheDocument();
  });

  it("A9: B7 counts each marketplace, sends the ticked ones with the sale, and says they are being sent", async () => {
    const rows = nine();
    api.salePreview.mockResolvedValue({ products: 6, marketplaces: [{ channel: "amazon", label: "Amazon", ready: 4, needs: 2, unavailable: 0, locked: false }] });
    api.putOnSale.mockResolvedValue({
      onSale: 6, missing: 0, failed: 0, finished: false, state: "QUEUE", version: 10,
      products: rows.slice(0, 6).map((r) => ({ productId: r.product!.id, name: r.product!.name, status: "onSale", version: 3 })),
    });
    renderScreen(queue(rows));
    fireEvent.click(await screen.findByRole("button", { name: "Put ready ones on sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Put 6 on sale" }));
    expect(await screen.findByRole("checkbox", { name: "Amazon · 4 products" })).toBeChecked();
    expect(api.salePreview).toHaveBeenCalledTimes(1);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Put 6 on sale" }));
    await waitFor(() => expect(api.putOnSale).toHaveBeenCalledTimes(1));
    expect(api.putOnSale.mock.calls[0]![4]).toEqual(["amazon"]);
    expect(await screen.findByText(/Marketplaces are being sent; any problem shows on that product\./)).toBeInTheDocument();
  });

  it("A9: unticking a marketplace sends none, and a shop without the plan sees it locked and sends none", async () => {
    const rows = nine();
    api.salePreview.mockResolvedValue({ products: 6, marketplaces: [{ channel: "amazon", label: "Amazon", ready: 4, needs: 2, unavailable: 0, locked: false }] });
    api.putOnSale.mockResolvedValue({ onSale: 6, missing: 0, failed: 0, finished: false, state: "QUEUE", version: 10, products: rows.slice(0, 6).map((r) => ({ productId: r.product!.id, name: r.product!.name, status: "onSale", version: 3 })) });
    renderScreen(queue(rows));
    fireEvent.click(await screen.findByRole("button", { name: "Put ready ones on sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Put 6 on sale" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Amazon · 4 products" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Put 6 on sale" }));
    await waitFor(() => expect(api.putOnSale).toHaveBeenCalledTimes(1));
    expect(api.putOnSale.mock.calls[0]![4]).toEqual([]);
    expect(screen.queryByText(/Marketplaces are being sent/)).not.toBeInTheDocument();
  });

  it("A9: a shop without the Channels plan reads the marketplace as locked and sends none", async () => {
    const rows = nine();
    api.salePreview.mockResolvedValue({ products: 6, marketplaces: [{ channel: "amazon", label: "Amazon", ready: 0, needs: 0, unavailable: 0, locked: true }] });
    api.putOnSale.mockResolvedValue({ onSale: 6, missing: 0, failed: 0, finished: false, state: "QUEUE", version: 10, products: rows.slice(0, 6).map((r) => ({ productId: r.product!.id, name: r.product!.name, status: "onSale", version: 3 })) });
    renderScreen(queue(rows));
    fireEvent.click(await screen.findByRole("button", { name: "Put ready ones on sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Put 6 on sale" }));
    expect(await screen.findByRole("button", { name: "Amazon · needs the Channels plan" })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Put 6 on sale" }));
    await waitFor(() => expect(api.putOnSale).toHaveBeenCalledTimes(1));
    expect(api.putOnSale.mock.calls[0]![4]).toEqual([]);
  });

  it("nothing ticked says to tick products, and none ready says so (B7 Empty)", async () => {
    const rows = [row("A", { state: "needs", missing: ["price"] })];
    renderScreen(queue(rows));
    fireEvent.click(await screen.findByRole("button", { name: "Put 0 on sale" }));
    expect(screen.getByText("Tick the products to put on sale.")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select A" })[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Put 1 on sale" }));
    expect(await screen.findByText("None of these is ready yet. Each still needs something — open one to finish it.")).toBeInTheDocument();
  });

  it("each product its own sale: failures are counted and Try again goes for those only (B7 Partial, Q16)", async () => {
    const rows = [row("A"), row("B"), row("C")];
    api.putOnSale
      .mockResolvedValueOnce({ onSale: 2, missing: 0, failed: 1, finished: false, state: "QUEUE", version: 10, products: [
        { productId: "p1", name: "A", status: "onSale", version: 3 }, { productId: "p2", name: "B", status: "onSale", version: 3 }, { productId: "p3", name: "C", status: "failed", reason: "error" }] })
      .mockResolvedValueOnce({ onSale: 1, missing: 0, failed: 0, finished: true, state: "FINISHED", version: 11, products: [{ productId: "p3", name: "C", status: "onSale", version: 3 }] });
    renderScreen(queue(rows));
    fireEvent.click(await screen.findByRole("button", { name: "Put ready ones on sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Put 3 on sale" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Put 3 on sale" }));
    expect(await screen.findByText("2 on sale · 1 couldn't be put on sale just now")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again for these 1" }));
    await waitFor(() => expect(api.putOnSale).toHaveBeenCalledTimes(2));
    expect(api.putOnSale.mock.calls[1]![2].map((p: { productId: string }) => p.productId)).toEqual(["p3"]);
    expect(await screen.findByText("3 on sale")).toBeInTheDocument();
  });

  it("a product changed elsewhere is not retried blind: only failures of its own are (B7 Refused)", async () => {
    api.putOnSale.mockResolvedValueOnce({ onSale: 1, missing: 0, failed: 2, finished: false, state: "QUEUE", version: 10, products: [
      { productId: "p1", name: "A", status: "onSale", version: 3 }, { productId: "p2", name: "B", status: "failed", reason: "changed" }, { productId: "p3", name: "C", status: "failed", reason: "error" }] });
    renderScreen(queue([row("A"), row("B"), row("C")]));
    fireEvent.click(await screen.findByRole("button", { name: "Put ready ones on sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Put 3 on sale" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Put 3 on sale" }));
    expect(await screen.findByRole("button", { name: "Try again for these 1" })).toBeInTheDocument();
    expect(screen.getByText("Changed on another device — check it.")).toBeInTheDocument();
  });

  it("nothing went on sale: says nothing changed and offers Try again (B7 Retryable error)", async () => {
    api.putOnSale.mockRejectedValue(new ApiError("Server error", 500));
    renderScreen(queue([row("A")]));
    fireEvent.click(await screen.findByRole("button", { name: "Put ready ones on sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Put 1 on sale" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Put 1 on sale" }));
    expect(await screen.findByText("Couldn't put them on sale just now. Nothing changed. Try again.")).toBeInTheDocument();
  });

  it("a price just confirmed for the colours is read back in the sale sheet (B7 First use)", async () => {
    const rows = ["Green", "Blue", "Maroon"].map((n) => {
      const r = row(`Kurta ${n}`, { state: "needs", missing: ["price"], version: 4 });
      return { ...r, group: { ...r.group, label: "Kurta", familyKey: "kurta" } };
    });
    const card = { field: "price" as const, products: rows.map((r) => ({ productId: r.product!.id, name: r.product!.name, version: 4, familyKey: "kurta" })) };
    api.setValues.mockResolvedValue({ status: "done", field: "price", applied: 3, version: 10, products: rows.map((r) => ({ productId: r.product!.id, name: r.product!.name, status: "applied", version: 5 })) });
    const ready = rows.map((r) => ({ ...r, state: "ready" as const, missing: [] }));
    renderScreen(queue(rows, { valueCards: [card] }));
    fireEvent.click(await screen.findByRole("button", { name: "Same price for all" }));
    fireEvent.change(screen.getByLabelText("Price in rupees"), { target: { value: "899" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    api.current.mockResolvedValue({ batch: queue(ready, { version: 10 }) });
    fireEvent.click(await screen.findByRole("button", { name: "Yes, ₹899 each" }));
    await screen.findByText("₹899 set on 3.");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(await screen.findByRole("button", { name: "Put ready ones on sale" }));
    fireEvent.click(screen.getByRole("button", { name: "Put 3 on sale" }));
    expect(await screen.findByText("Prices: ₹899 each for the 3 Kurta colours, as you confirmed.")).toBeInTheDocument();
  });
});

describe("B8 close (A11)", () => {
  const openMenu = async () => {
    fireEvent.pointerDown(await screen.findByRole("button", { name: "Batch actions" }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Close batch" }));
  };

  it("asks first, says the drafts stay, closes, and the batch is gone from the screen (R13)", async () => {
    api.close.mockResolvedValue({ state: "CLOSED", closed: true, closeRequested: false });
    api.current.mockResolvedValue({ batch: null });
    renderScreen(queue([row("A"), row("B")]));
    await openMenu();
    expect(await screen.findByText("Close this batch?")).toBeInTheDocument();
    expect(screen.getByText("Its 2 drafts stay in Drafts. Photos you didn't use stay in your library.")).toBeInTheDocument();
    expect(api.close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close batch" }));
    await waitFor(() => expect(api.close).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith("Batch closed"));
  });

  it("Keep it open closes nothing (B8)", async () => {
    renderScreen(queue([row("A")]));
    await openMenu();
    fireEvent.click(await screen.findByRole("button", { name: "Keep it open" }));
    expect(api.close).not.toHaveBeenCalled();
  });

  it("a batch with no drafts says no drafts were made, and one being made says drafts are finished first (B8 Empty, Partial)", async () => {
    const { unmount } = renderScreen(queue([], { state: "GROUPED" }));
    await openMenu();
    expect((await screen.findAllByText("Close this batch? Its photos stay in your library; no drafts were made.")).length).toBeGreaterThan(0);
    unmount();
    renderScreen(queue([row("A")], { state: "MAKING" }));
    await openMenu();
    expect(await screen.findByText("Photos still uploading stop here. Drafts already made stay in Drafts; any still being made are finished first.")).toBeInTheDocument();
  });

  it("a failed close says so and offers Try again (B8 Retryable error)", async () => {
    api.close.mockRejectedValue(new ApiError("Server error", 500));
    renderScreen(queue([row("A")]));
    await openMenu();
    fireEvent.click(await screen.findByRole("button", { name: "Close batch" }));
    expect(await screen.findByText("Couldn't close it just now. Try again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("closing from B3's empty state asks first, like every stage (B8, U5 review)", async () => {
    renderScreen(queue([], { state: "GROUPED", rows: [] }));
    fireEvent.click(await screen.findByRole("button", { name: "Choose photos" }));
    expect(await screen.findByText("Close this batch?")).toBeInTheDocument();
    expect(api.close).not.toHaveBeenCalled();
  });
});

describe("Back to batch and the batch line (A12, R14)", () => {
  it("a row opens its product with the way back to the same row, and the page scrolls to it (A12)", async () => {
    const rows = [row("A"), row("B")];
    renderScreen(queue(rows), { scrollTo: "p2" });
    const link = (await screen.findAllByRole("link", { name: "B" }))[0]!;
    expect(link.getAttribute("href")).toBe(batchRowHref("org-1", "p2"));
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
  });

  it("the form's Back says Back to batch at the row while the batch is open, Back to products once it finished (A12, B4 Stale)", () => {
    expect(backFromBatch("org-1", "batch", "p2", "p9", true)).toEqual({ href: "/org/org-1/products/photos?row=p2", toBatch: true });
    expect(backFromBatch("org-1", "batch", undefined, "p9", true)).toEqual({ href: "/org/org-1/products/photos?row=p9", toBatch: true });
    expect(backFromBatch("org-1", "batch", "p2", "p9", false)).toEqual({ href: "/org/org-1/products", toBatch: false });
    expect(backFromBatch("org-1", "//evil.example", "p2", "p9", true)).toBeNull();
    expect(backFromBatch("org-1", undefined, "p2", "p9", true)).toBeNull();
  });

  it("the Drafts and home line says the stage in the deck's words (B9)", () => {
    const line = (over: object) => ({ batchId: "b1", state: "QUEUE" as const, startedAt: START, toFinish: 4, sortFailed: false, ...over });
    expect(batchLineText(line({ state: "UPLOADING", toFinish: null }), "drafts")).toBe("Batch of 20 Dec · uploading");
    expect(batchLineText(line({}), "drafts")).toBe("Batch of 20 Dec · 4 to finish");
    expect(batchLineText(line({}), "home")).toBe("Your batch of 20 Dec · 4 to finish");
    expect(batchLineText(line({ state: "GROUPED", toFinish: null }), "home")).toBe("Your photos are sorted — check the groups");
    expect(batchLineText(line({ state: "GROUPED", toFinish: null, sortFailed: true }), "home")).toBe("We couldn't sort your photos — sort them yourself");
  });
});

describe("pure rules", () => {
  it("reads amounts as rupees, whole stock and grams kept as kilograms (D8)", () => {
    expect(readAmount("price", "₹1,299.50")).toEqual({ amount: 1299.5, shown: "1299.50" });
    expect(readAmount("price", "0")).toBeNull();
    expect(readAmount("price", "12.345")).toBeNull();
    expect(readAmount("stock", "12.5")).toBeNull();
    expect(readAmount("stock", "0")).toEqual({ amount: 0, shown: "0" });
    expect(readAmount("weight", "250")).toEqual({ amount: 0.25, shown: "250" });
    expect(readAmount("price", "")).toBeNull();
  });

  it("a price defaults to the biggest family, else everyone (B6 First use)", () => {
    const p = (productId: string, familyKey: string | null) => ({ productId, familyKey });
    expect(defaultTicked([p("a", "k"), p("b", "k"), p("c", "k"), p("d", null)])).toEqual(["a", "b", "c"]);
    expect(defaultTicked([p("a", null), p("b", null)])).toEqual(["a", "b"]);
  });

  it("the version a write returned wins over the queue's older one (D7)", () => {
    let hook!: ReturnType<typeof useAdoptedVersions>;
    function Probe() {
      hook = useAdoptedVersions();
      return null;
    }
    render(<Probe />);
    hook.adopt([{ productId: "p1", name: "A", status: "applied", version: 7 }, { productId: "p2", name: "B", status: "refused", reason: "changed" }]);
    expect(hook.seen("p1", 4)).toBe(7);
    expect(hook.seen("p1", 9)).toBe(9);
    expect(hook.seen("p2", 4)).toBe(4);
  });
});
