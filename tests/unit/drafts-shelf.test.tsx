/**
 * Release N+1's screens (listing-drafts U11, ux.md S1, S6-S8): the Drafts tab and its rows, a draft's own page, Home's
 * line and setup step, and "Carry on?". Each test name carries the R or A id it closes.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api-error";
import type { ProductForTable, ProductStats } from "@/components/product/console/types";
import { DRAFT_MESSAGE, SALE_ITEM } from "@server/catalog/product-draft.types";

const h = vi.hoisted(() => ({ apiRequest: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiRequest: h.apiRequest, TRANSFER_TIMEOUT_MS: 120_000 }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, refresh: h.refresh }),
  useSearchParams: () => new URLSearchParams("shelf=drafts"),
  useParams: () => ({ orgId: "org-1" }),
  usePathname: () => "/org/org-1/products",
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/hooks/core/useMediaQuery", async (actual) => ({
  ...(await actual<typeof import("@/hooks/core/useMediaQuery")>()),
  useIsTabletUp: () => true,
}));

const { ProductsContainer } = await import("@/components/product/console/productsList");
const { productTabs } = await import("@/components/product/console/productsList/product-tabs");
const { draftRow } = await import("@/data-access-layer/admin/product-rows");
const { thingsLeftLine, agoWords, missingOfDetails } = await import("@/components/product/console/draft-row");
const { DraftPage } = await import("@/components/product/console/DraftPage");
const { ShopPlanProvider } = await import("@/components/subscriptions/plan-context");
const { ALL_ON } = await import("@server/subscriptions/feature-access.types");
const { CarryOnNotice } = await import("@/components/shared/forms/product/CarryOnNotice");
const { readKeptProduct, CREATION_DRAFT_KEY, creationDraftKey } = await import("@/components/shared/forms/product/carry-on");
const { attentionLines } = await import("@/components/org/home/attention-lines");
const { SetupList } = await import("@/components/org/home/setup-list");
const { HOME_COPY } = await import("@/components/org/home/home-copy");
const { deriveOnboarding } = await import("@server/catalog/org-onboarding.types");

const stats: ProductStats = {
  totalProducts: 4, familyCount: 0, archivedProducts: 1, draftProducts: 2, lowStockProducts: 1,
  outOfStockProducts: 0, featuredProducts: 0, totalInventoryValue: 0,
};

const draftRead = (over: Partial<Parameters<typeof draftRow>[0]> = {}) => ({
  id: "d-1", name: null, sku: null, price: null, currency: "INR", stock: 0, stockByLocation: [], lowStockThreshold: 2, flags: [],
  thumbnail: null, weight: null, description: null, categoryId: null, lastEditedAt: new Date(Date.now() - 3 * 3_600_000),
  teamEditedAt: null, createdAt: new Date("2026-12-01"), category: null, org: { id: "org-1", name: "Noor", code: "NOOR" }, ...over,
});

const showDrafts = (rows: ProductForTable[]) =>
  render(
    <ProductsContainer
      initialData={{ products: rows, pagination: { page: 1, limit: 10, total: rows.length, totalPages: 1 } }}
      initialStats={stats}
      initialFilters={{ orgId: "org-1", page: 1, limit: 10, shelf: "drafts" }}
      categories={[]}
      addHref="/org/org-1/products/new"
    />,
  );

beforeEach(() => {
  h.apiRequest.mockReset();
  h.push.mockReset();
  h.refresh.mockReset();
  localStorage.clear();
});

describe("the tabs (R8, Q14)", () => {
  it("R8: On sale, Low stock, Sold out, Drafts and Archived, each with its own count, and Drafts is its own shelf", () => {
    const tabs = productTabs("/org/org-1/products", new URLSearchParams(), stats);
    expect(tabs.map((t) => [t.label, t.count])).toEqual([["On sale", 4], ["Low stock", 1], ["Sold out", 0], ["Drafts", 2], ["Archived", 1]]);
    expect(tabs.find((t) => t.key === "drafts")?.href).toBe("/org/org-1/products?shelf=drafts");
    expect(tabs.find((t) => t.key === "on_sale")?.href).toBe("/org/org-1/products");
  });
});

describe("a draft's row (R8, A16)", () => {
  it("A16: a draft with a photo, a name and a category and nothing else says '2 things left · Packed weight, Description' once price and stock are in", () => {
    const row = draftRow(
      draftRead({ name: "Emerald Abaya", thumbnail: "https://placehold.co/600x600", categoryId: "c1", category: { id: "c1", name: "Abaya" }, price: 89_900, stockByLocation: [{ orgAddressId: "l", quantity: 0 }] }),
      false,
    );
    expect(row.draft?.missing).toEqual([SALE_ITEM.WEIGHT, SALE_ITEM.DESCRIPTION]);
    expect(thingsLeftLine(row.draft!.missing)).toBe("2 things left · Packed weight, Description");
  });

  it("R8: one thing left, nothing left, and 'and more' past two", () => {
    expect(thingsLeftLine([SALE_ITEM.PRICE])).toBe("1 thing left · Price");
    expect(thingsLeftLine([])).toBe("Ready to put on sale");
    expect(thingsLeftLine([SALE_ITEM.PHOTO, SALE_ITEM.NAME, SALE_ITEM.CATEGORY, SALE_ITEM.PRICE])).toBe("4 things left · Photo, Name +2 more");
  });

  it("R4, R8: a row never carries a price or a name the shop did not enter", () => {
    const row = draftRow(draftRead(), false);
    expect(row.price).toBeNull();
    expect(row.name).toBe("");
  });

  it("R8: how long ago it changed, in the deck's words", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    expect(agoWords(new Date("2026-12-19T11:59:40Z"), now)).toBe("just now");
    expect(agoWords(new Date("2026-12-19T11:59:00Z"), now)).toBe("1 minute ago");
    expect(agoWords(new Date("2026-12-19T09:00:00Z"), now)).toBe("3 hours ago");
    expect(agoWords(new Date("2026-12-17T12:00:00Z"), now)).toBe("2 days ago");
  });

  it("R8: the team's label comes from how it was made, not from teamEditedAt", () => {
    expect(draftRow(draftRead(), true).draft?.madeByTeam).toBe(true);
    expect(draftRow(draftRead({ teamEditedAt: new Date() }), false).draft?.madeByTeam).toBe(false);
  });
});

describe("the Drafts shelf on screen (R8)", () => {
  it("R8: 'Untitled' for an unnamed draft, Continue, the footer, and no bulk selection", () => {
    showDrafts([draftRow(draftRead(), false)]);
    expect(screen.getAllByText("Untitled").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Continue" })[0]).toHaveAttribute("href", "/org/org-1/products/d-1/edit");
    expect(screen.getByText(/Drafts are saved as you go/)).toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.getAllByText("Draft").length).toBeGreaterThan(0);
  });

  it("S1: a draft's row shows its photo, or the placeholder picture when it has none", () => {
    const { container } = showDrafts([draftRow(draftRead({ id: "d-a", thumbnail: "https://placehold.co/600x600" }), false), draftRow(draftRead({ id: "d-b" }), false)]);
    const sources = Array.from(container.querySelectorAll("img")).map((img) => decodeURIComponent(img.getAttribute("src") ?? ""));
    expect(sources.some((src) => src.includes("placehold.co/600x600"))).toBe(true);
    expect(sources.some((src) => src.includes("bhendi-bazaar.png"))).toBe(true);
  });

  it("S1 Stale: coming back to the tab re-reads the list, not more than once in 30 seconds", () => {
    vi.useFakeTimers();
    try {
      showDrafts([draftRow(draftRead(), false)]);
      const back = () => {
        Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      };
      back();
      expect(h.refresh).not.toHaveBeenCalled();
      vi.advanceTimersByTime(31_000);
      back();
      expect(h.refresh).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(5_000);
      back();
      expect(h.refresh).toHaveBeenCalledTimes(1);
      // Going away is not coming back.
      vi.advanceTimersByTime(60_000);
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      expect(h.refresh).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("S1: 'Changed {time ago}' reads the clock after mount, and its column labels come from the copy module", async () => {
    showDrafts([draftRow(draftRead(), false)]);
    expect(await screen.findByText("Changed 3 hours ago")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Changed" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Actions" })).toBeInTheDocument();
  });

  it("video-input A3: a draft whose video is being read says so on its own row, and says when it is read; others say nothing", () => {
    showDrafts([draftRow(draftRead(), false, "watching")]);
    expect(screen.getAllByText("Watching your video…").length).toBeGreaterThan(0);
    cleanup();
    showDrafts([draftRow(draftRead(), false, "ready")]);
    expect(screen.getAllByText("Video read — check what we found").length).toBeGreaterThan(0);
    cleanup();
    showDrafts([draftRow(draftRead(), false)]);
    expect(screen.queryByText("Watching your video…")).not.toBeInTheDocument();
    expect(screen.queryByText("Video read — check what we found")).not.toBeInTheDocument();
  });

  it("R8: no drafts says so, in the deck's words", () => {
    showDrafts([]);
    expect(screen.getByText("No drafts")).toBeInTheDocument();
    expect(screen.getByText("A product you start is kept here until you put it on sale.")).toBeInTheDocument();
  });

  it("R9: Remove draft… asks first, then removes, and the row and the tab count go", async () => {
    h.apiRequest.mockResolvedValue({ removed: true });
    showDrafts([draftRow(draftRead(), false)]);
    fireEvent.keyDown(screen.getAllByRole("button", { name: /Actions for/ })[0], { key: "Enter" });
    fireEvent.click(await screen.findByText("Remove draft…"));
    expect(await screen.findByText("Remove this draft?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove draft" }));
    await waitFor(() => expect(h.apiRequest).toHaveBeenCalledWith("/api/org/org-1/products/d-1/draft", expect.objectContaining({ method: "DELETE" })));
    await waitFor(() => expect(screen.getByText("No drafts")).toBeInTheDocument());
  });

  it("R9: a draft put on sale meanwhile is refused in the sheet's own words", async () => {
    h.apiRequest.mockRejectedValue(new ApiError(DRAFT_MESSAGE.CANNOT_REMOVE, 409));
    showDrafts([draftRow(draftRead(), false)]);
    fireEvent.keyDown(screen.getAllByRole("button", { name: /Actions for/ })[0], { key: "Enter" });
    fireEvent.click(await screen.findByText("Remove draft…"));
    fireEvent.click(await screen.findByRole("button", { name: "Remove draft" }));
    await waitFor(() => expect(h.apiRequest).toHaveBeenCalled());
    expect(await screen.findByText(/Archive it instead/)).toBeInTheDocument();
  });
});

describe("a draft's own page (S6)", () => {
  const product = {
    id: "d-1", slug: "", name: "", description: "", price: 0, currency: "INR", category: { id: "", name: "" }, tags: [], flags: [], stock: 0,
    lowStockThreshold: 2, weight: 0, media: [], thumbnail: "", org: { id: "org-1", name: "Noor", code: "NOOR", handle: "noor" },
    stockLocations: [], createdAt: new Date(), version: 1, lastEditedAt: null, lastEditedBy: null, teamEditedAt: null, isDraft: true, draftStep: null,
  };

  it("R8: the Draft badge, '{n} things left before Put on sale', 'Not added yet', Continue and Remove draft…, and no See it live", () => {
    render(<DraftPage product={product as never} missing={missingOfDetails(product)} madeByTeam />);
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByText("7 things left before Put on sale")).toBeInTheDocument();
    expect(screen.getAllByText("Not added yet").length).toBeGreaterThan(0);
    expect(screen.getByText("Made by the Bhendi-Bazaar.Com team")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue" })).toHaveAttribute("href", "/org/org-1/products/d-1/edit");
    expect(screen.getByRole("button", { name: "Remove draft…" })).toBeInTheDocument();
    expect(screen.queryByText(/See it live|Archive|Delete/)).toBeNull();
  });

  it("R8: nothing left reads 'Ready to put on sale'", () => {
    render(<DraftPage product={product as never} missing={[]} madeByTeam={false} />);
    expect(screen.getByText("Ready to put on sale")).toBeInTheDocument();
  });
});

describe("Home (A16, R18)", () => {
  const quiet = {
    toPack: { ok: true as const, value: { count: 0, oldestPaidAt: null } }, lowStock: { ok: true as const, value: { count: 0, soldOut: 0, soonestDays: null } },
    channel: { ok: true as const, value: null }, stock: { ok: true as const, value: null }, listingProblems: { ok: true as const, value: null }, listingStarts: { ok: true as const, value: null },
    channelAsks: { ok: true as const, value: null }, channelNeeds: { ok: true as const, value: [] }, photos: { ok: true as const, value: 0 },
    teamEdits: { ok: true as const, value: { count: 0, productId: null } },
  };

  it("A16: '3 drafts to finish' opens the Drafts shelf, '1 draft to finish' for one, and no line for none", () => {
    const now = new Date();
    expect(attentionLines("o1", quiet, now, 3)[0]).toMatchObject({ text: "3 drafts to finish", href: "/org/o1/products?shelf=drafts" });
    expect(attentionLines("o1", quiet, now, 1)[0]).toMatchObject({ text: "1 draft to finish" });
    expect(attentionLines("o1", quiet, now, 0)).toEqual([]);
    expect(attentionLines("o1", quiet, now, 238)[0].text).toBe("238 drafts to finish");
  });

  it("A16: the product count reads '{n} on sale · {m} drafts'", () => {
    expect(HOME_COPY.productCount(5, 3)).toBe("5 on sale · 3 drafts");
    expect(HOME_COPY.productCount(0, 1)).toBe("0 on sale · 1 draft");
  });

  const status = deriveOnboarding({ productsOnSale: 0, pickupReady: false, hasLogo: false, hasTagline: false, shared: false, hidden: false });

  it("A17, R18: with only drafts, 'Add your first product' stays open with its hint and Continue opens the newest draft", () => {
    render(<SetupList orgId="o1" setup={{ ok: true, value: status }} share={null} newestDraftId="d-9" />);
    expect(screen.getByText("Add your first product")).toBeInTheDocument();
    expect(screen.getByText("Your draft is waiting — put it on sale to finish this step.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue" })).toHaveAttribute("href", "/org/o1/products/d-9/edit");
  });

  it("R18: with no drafts the step is today's, with no hint", () => {
    render(<SetupList orgId="o1" setup={{ ok: true, value: status }} share={null} />);
    expect(screen.queryByText(/Your draft is waiting/)).toBeNull();
  });

  it("R18: the step is done only by a product on sale", () => {
    const done = deriveOnboarding({ productsOnSale: 1, pickupReady: false, hasLogo: false, hasTagline: false, shared: false, hidden: false });
    expect(done.steps.find((s) => s.key === "product")?.done).toBe(true);
    expect(status.steps.find((s) => s.key === "product")?.done).toBe(false);
  });
});

describe("Carry on? (A17, R17)", () => {
  const kept = (values: Record<string, unknown>) => JSON.stringify({ savedAt: Date.now(), values });

  it("A17: a kept copy with typing in it becomes a create body of only what was typed", () => {
    const read = readKeptProduct(kept({ name: "Old abaya", price: 0, weight: 0, media: [{ kind: "IMAGE", ref: "https://cdn/x.jpg", isThumbnail: true }] }));
    expect(read.kind).toBe("found");
    if (read.kind === "found") {
      expect(read.body.name).toBe("Old abaya");
      expect(read.body.price).toBeNull();
      expect(read.photosLost).toBe(false);
    }
  });

  it("A17: a photo that was only on the device is dropped and the notice says so", () => {
    const read = readKeptProduct(kept({ name: "Old", media: [{ kind: "IMAGE", ref: "blob:http://x/1", isThumbnail: true }] }));
    expect(read).toMatchObject({ kind: "found", photosLost: true });
  });

  it("A17: nothing typed is no question; garbage is 'unreadable'; no copy is none", () => {
    expect(readKeptProduct(kept({ name: "", price: 0 })).kind).toBe("none");
    expect(readKeptProduct("{not json").kind).toBe("unreadable");
    expect(readKeptProduct(null).kind).toBe("none");
  });

  it("F2: a member who may not add products is not asked, and the kept copy stays on the device", async () => {
    localStorage.setItem(creationDraftKey("org-1"), kept({ name: "Old abaya" }));
    render(
      <ShopPlanProvider shop="Noor" features={ALL_ON} canAddProducts={false}>
        <CarryOnNotice />
      </ShopPlanProvider>,
    );
    await waitFor(() => expect(screen.queryByText(/carry on\?/)).toBeNull());
    expect(localStorage.getItem(creationDraftKey("org-1"))).not.toBeNull();
  });

  it("F2: a member who may add is asked", async () => {
    localStorage.setItem(creationDraftKey("org-1"), kept({ name: "Old abaya" }));
    render(
      <ShopPlanProvider shop="Noor" features={ALL_ON} canAddProducts>
        <CarryOnNotice />
      </ShopPlanProvider>,
    );
    expect(await screen.findByText("We kept a product you were making on this device — carry on?")).toBeInTheDocument();
  });

  it("A17: Carry on makes the draft, clears the copy, and opens it", async () => {
    localStorage.setItem(creationDraftKey("org-1"), kept({ name: "Old abaya" }));
    h.apiRequest.mockResolvedValue({ id: "d-7", version: 1, lastEditedAt: new Date(), draftStep: null, putOnSaleAt: null });
    render(<CarryOnNotice />);
    expect(await screen.findByText("We kept a product you were making on this device — carry on?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Carry on" }));
    await waitFor(() => expect(h.push).toHaveBeenCalledWith("/org/org-1/products/d-7/edit"));
    expect(h.apiRequest).toHaveBeenCalledWith("/api/org/org-1/products/drafts", expect.objectContaining({ method: "POST", body: expect.objectContaining({ name: "Old abaya" }) }));
    expect(localStorage.getItem(creationDraftKey("org-1"))).toBeNull();
  });

  it("A17: a failed Carry on says so, keeps the copy, and offers Try again", async () => {
    localStorage.setItem(creationDraftKey("org-1"), kept({ name: "Old abaya" }));
    h.apiRequest.mockRejectedValue(new ApiError("boom", 500));
    render(<CarryOnNotice />);
    fireEvent.click(await screen.findByRole("button", { name: "Carry on" }));
    expect(await screen.findByText("Couldn't make the draft just now. Try again.")).toBeInTheDocument();
    expect(localStorage.getItem(creationDraftKey("org-1"))).not.toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("A17: Discard drops the copy and the notice never returns", async () => {
    localStorage.setItem(creationDraftKey("org-1"), kept({ name: "Old abaya" }));
    const { unmount } = render(<CarryOnNotice />);
    fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
    expect(localStorage.getItem(creationDraftKey("org-1"))).toBeNull();
    unmount();
    render(<CarryOnNotice />);
    expect(screen.queryByText(/carry on\?/)).toBeNull();
  });

  it("A17: an unreadable copy is discarded with its own words", async () => {
    localStorage.setItem(creationDraftKey("org-1"), "{broken");
    render(<CarryOnNotice />);
    expect(await screen.findByText("We couldn't read what was kept on this device.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(localStorage.getItem(creationDraftKey("org-1"))).toBeNull();
  });

  it("S8: the kept copy is per shop: another shop on the same device does not see it", async () => {
    localStorage.setItem(creationDraftKey("org-2"), kept({ name: "Other shop's abaya" }));
    render(<CarryOnNotice />);
    await waitFor(() => expect(screen.queryByText(/carry on\?/)).toBeNull());
    expect(localStorage.getItem(creationDraftKey("org-2"))).not.toBeNull();
  });

  it("S8: a copy under the old device-wide key is offered once, moved to this shop's key, never orphaned", async () => {
    localStorage.setItem(CREATION_DRAFT_KEY, kept({ name: "Old abaya" }));
    render(<CarryOnNotice />);
    expect(await screen.findByText("We kept a product you were making on this device — carry on?")).toBeInTheDocument();
    expect(localStorage.getItem(CREATION_DRAFT_KEY)).toBeNull();
    expect(localStorage.getItem(creationDraftKey("org-1"))).not.toBeNull();
  });

  it("S8 Refused: a member the server refuses to make a draft does not see the notice, and the copy stays", async () => {
    localStorage.setItem(creationDraftKey("org-1"), kept({ name: "Old abaya" }));
    h.apiRequest.mockRejectedValue(new ApiError("no", 403));
    render(<CarryOnNotice />);
    fireEvent.click(await screen.findByRole("button", { name: "Carry on" }));
    await waitFor(() => expect(screen.queryByText(/carry on\?/)).toBeNull());
    expect(screen.queryByText("Couldn't make the draft just now. Try again.")).toBeNull();
    expect(localStorage.getItem(creationDraftKey("org-1"))).not.toBeNull();
  });

  it("S8 Partial: when its photos were device-only, Add photos makes the draft and opens its photos step", async () => {
    localStorage.setItem(creationDraftKey("org-1"), kept({ name: "Old abaya", media: [{ ref: "blob:x" }] }));
    h.apiRequest.mockResolvedValue({ id: "d-8", version: 1, lastEditedAt: new Date(), draftStep: null, putOnSaleAt: null });
    render(<CarryOnNotice />);
    expect(await screen.findByText("Its photos weren't uploaded — add them again.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add photos" }));
    await waitFor(() => expect(h.push).toHaveBeenCalledWith("/org/org-1/products/d-8/edit?step=photos"));
  });
});

describe("the rename (Q19)", () => {
  it("Q19: the team is 'Bhendi-Bazaar.Com team' in what the shop reads", async () => {
    const { TEAM_EDIT_COPY } = await import("@/components/product/team/team-edit-copy");
    const { TEAM_EDITOR } = await import("@server/catalog/product-edit");
    expect(TEAM_EDIT_COPY.badge(new Date("2026-10-30"))).toContain("Edited by Bhendi-Bazaar.Com team");
    expect(TEAM_EDITOR).toBe("Bhendi-Bazaar.Com team");
  });
});

describe("review fixes (A16, S8)", () => {
  it("A16: a failed drafts read keeps its own retry line, never 'nothing to do'", () => {
    const q = { toPack: { ok: true as const, value: { count: 0, oldestPaidAt: null } }, lowStock: { ok: true as const, value: { count: 0, soldOut: 0, soonestDays: null } }, channel: { ok: true as const, value: null }, stock: { ok: true as const, value: null }, listingProblems: { ok: true as const, value: null }, listingStarts: { ok: true as const, value: null }, channelAsks: { ok: true as const, value: null }, channelNeeds: { ok: true as const, value: [] }, photos: { ok: true as const, value: 0 }, teamEdits: { ok: true as const, value: { count: 0, productId: null } } };
    expect(attentionLines("o1", q, new Date(), { ok: false })[0]).toMatchObject({ key: "drafts", ok: false });
  });

  it("S8: an unreadable copy is discarded when the notice shows, so it never returns", async () => {
    localStorage.setItem(CREATION_DRAFT_KEY, "{broken");
    render(<CarryOnNotice />);
    expect(await screen.findByText("We couldn't read what was kept on this device.")).toBeInTheDocument();
    expect(localStorage.getItem(CREATION_DRAFT_KEY)).toBeNull();
  });
});
