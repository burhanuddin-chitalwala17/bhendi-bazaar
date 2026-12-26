/**
 * sale-preview U5: the ready card, the preview, "Where it will sell", the can't-tick sheet and Put on sale to the places chosen
 * (P1-P5; A1-A5, A7, A10, A11). Routes are stubbed at `apiRequest`; nothing reaches a network. Names carry the id they close.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductDetails } from "@/components/product/console/types";
import type { SellPlacesDTO } from "@server/channels/sell-places.types";
import { draftApi } from "../helpers/draft-api";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, useParams: () => ({ orgId: "org-1" }), usePathname: () => "/org/org-1/products/d-1/edit" }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "unauthenticated" }) }));
vi.mock("@/components/listing/voice/useSignedInUser", () => ({ useSignedInUserId: () => "" }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
// happy-dom is 1024px wide, which is `lg:`: the form factor is chosen here, not by the runner.
const wide = vi.hoisted(() => ({ desktop: false }));
vi.mock("@/hooks/core/useMediaQuery", async (actual) => ({ ...(await actual<object>()), useIsTabletUp: () => true, useIsDesktopUp: () => wide.desktop }));
vi.mock("@/components/product/product-media-manager", () => ({ ProductMediaManager: () => <div /> }));
const plan = vi.hoisted(() => ({ features: { channels: true, storefront: true, imageEnhancement: true } as Record<string, boolean> }));
vi.mock("@/components/subscriptions/plan-context", () => ({ useShopPlan: () => ({ shop: "Noor", features: plan.features }), ShopPlanProvider: ({ children }: { children: React.ReactNode }) => children }));

const api = draftApi();
const reads = vi.hoisted(() => ({ calls: [] as Array<{ url: string; method: string; body?: unknown }>, places: null as unknown, fail: false }));
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<object>()),
  apiRequest: (url: string, init: { method?: string; body?: unknown } = {}) => {
    if (url.includes("/sell-places")) {
      reads.calls.push({ url, method: init.method ?? "GET", body: init.body });
      if (reads.fail) return Promise.reject(new Error("down"));
      return Promise.resolve(reads.places);
    }
    return api.handler(url, init as never);
  },
}));

const { ProductForm } = await import("@/components/shared/forms/product");
const { SellPlaces } = await import("@/components/channel/SellPlaces");
const { useSellPlaces } = await import("@/components/channel/useSellPlaces");
const { useTickedChannels } = await import("@/components/channel/useTickedChannels");
const { tickedOf, whereOf, firstAsking, joinFacts } = await import("@/components/channel/sell-places-view");
const { readyCardShows } = await import("@/components/shared/forms/product/useReadyCard");
const { SELL_PLACES_COPY, CANT_TICK_COPY } = await import("@/components/channel/sell-places-copy");

const org = { id: "org-1", name: "Noor Attar House", code: "NOOR", handle: "noor" };
const location = { id: "loc-1", name: "Shop", city: "Mumbai", pincode: "400003", isActive: true };
const media = (ref: string, cover = false) => ({ id: ref, kind: "IMAGE", ref, isThumbnail: cover, slot: null }) as never;
const readyDraft = (over: Partial<ProductDetails> = {}): ProductDetails => ({
  id: "d-1", slug: "", name: "Emerald Abaya", description: "Soft crepe", price: 249_900, currency: "INR", category: { id: "cat-1", name: "Abaya" }, tags: [], flags: [], stock: 1,
  lowStockThreshold: 10, weight: 0.4, media: [media("https://cdn.example.com/1.jpg", true)], thumbnail: "https://cdn.example.com/1.jpg", org,
  stockLocations: [{ orgAddressId: "loc-1", locationName: "Shop", quantity: 1 }], createdAt: new Date(), version: 3, lastEditedAt: new Date(), lastEditedBy: "Aamir",
  teamEditedAt: null, isDraft: true, draftStep: "review", ...over,
});
const place = (over: Record<string, unknown> = {}) => ({ channel: "amazon", label: "Amazon", state: "ready", needs: [], moreNeeds: 0, status: null, ...over });
const placesDto = (marketplaces: unknown[], feeds: unknown[] = [], marked = 0): SellPlacesDTO => ({ productId: "d-1", marked, marketplaces, feeds }) as never;
const renderForm = (product: ProductDetails, extra: Record<string, unknown> = {}) =>
  render(
    <ProductForm categories={[{ id: "cat-1", name: "Abaya" }]} orgs={[org]} locations={[location]} onSubmit={vi.fn() as never} onCancel={vi.fn()} uploadEndpoints={{ token: "/t", confirm: "/c" }} product={product} {...extra} />,
  );

beforeEach(() => {
  api.reset();
  reads.calls.length = 0;
  reads.fail = false;
  reads.places = placesDto([place()]);
  plan.features = { channels: true, storefront: true, imageEnhancement: true };
  wide.desktop = false;
  router.push.mockReset();
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("the pure rules (P1, P3, P5)", () => {
  it("the card stands only while the minimum holds on a draft (A1, Q6)", () => {
    expect(readyCardShows([], false)).toBe(true);
    expect(readyCardShows(["weight"], false)).toBe(false);
    expect(readyCardShows([], true)).toBe(false);
    expect(readyCardShows(null, false)).toBe(false);
  });

  it("ticks start as every ready marketplace and the shop's unticking is kept (A5)", () => {
    const dto = placesDto([place(), place({ channel: "flipkart", label: "Flipkart", state: "made_in_hub" })]);
    expect(tickedOf(dto, new Set())).toEqual(["amazon"]);
    expect(tickedOf(dto, new Set(["amazon"] as const))).toEqual([]);
    expect(tickedOf(null, new Set())).toEqual([]);
  });

  it("the button names every place it sends to (P5, Q10)", () => {
    const dto = placesDto([place()]);
    expect(whereOf(dto, [])).toBe("Bhendi-Bazaar.Com");
    expect(whereOf(dto, ["amazon"])).toBe("Bhendi-Bazaar.Com and Amazon");
    const two = placesDto([place(), place({ channel: "flipkart", label: "Flipkart" })]);
    expect(whereOf(two, ["amazon", "flipkart"])).toBe("Bhendi-Bazaar.Com and 2 more");
  });

  it("the hint names the first marketplace still asking and joins its facts (P1)", () => {
    const dto = placesDto([place({ state: "needs", needs: ["a barcode", "the brand"] })]);
    expect(firstAsking(dto)?.label).toBe("Amazon");
    expect(joinFacts(["a barcode", "the brand"])).toBe("a barcode and the brand");
    expect(firstAsking(placesDto([place()]))).toBeNull();
  });
});

function Harness({ team = false, onSale = false, dto = placesDto([place()]) as SellPlacesDTO | null }) {
  reads.places = dto;
  const state = useSellPlaces({ orgId: "org-1", productId: "d-1", team, enabled: true, version: 1 });
  const ticks = useTickedChannels(state.places);
  return (
    <>
      <SellPlaces state={state} ticks={ticks} orgId="org-1" productId="d-1" productName="Emerald Abaya" onSale={onSale} team={team} chatHref="/org/org-1/products/d-1/chat" />
      <output data-testid="where">{ticks.where}</output>
    </>
  );
}

describe("Where it will sell (P3; A3, A4, A5, A11)", () => {
  it("lists Bhendi-Bazaar.Com as always, Amazon ready and ticked, and a feed as the shop's setting (A4)", async () => {
    render(<Harness dto={placesDto([place()], [{ channel: "google", state: "included", gap: null, outOfStock: false }])} />);
    expect(screen.getByText("Always")).toBeInTheDocument();
    expect(await screen.findByRole("checkbox", { name: /Amazon/ })).toBeChecked();
    expect(screen.getByText("Google Shopping: included, as your shop's setting says")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /Google/ })).toBeNull();
    expect(screen.getByTestId("where")).toHaveTextContent("Bhendi-Bazaar.Com and Amazon");
  });

  it("unticking Amazon makes the button name Bhendi-Bazaar.Com only (A5)", async () => {
    render(<Harness />);
    fireEvent.click(await screen.findByRole("checkbox", { name: /Amazon/ }));
    expect(screen.getByTestId("where")).toHaveTextContent(/^Bhendi-Bazaar.Com$/);
  });

  it("Amazon missing a barcode is unticked and says Needs a barcode; tapping opens the sheet with Answer in chat (A3)", async () => {
    render(<Harness dto={placesDto([place({ state: "needs", needs: ["a barcode"] })])} />);
    const row = await screen.findByRole("button", { name: /Amazon/ });
    expect(within(row).getByText("Needs a barcode")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
    fireEvent.click(row);
    expect(await screen.findByText("Amazon needs a barcode before it can be ticked.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Answer in chat" })).toHaveAttribute("href", "/org/org-1/products/d-1/chat");
    expect(screen.queryByRole("link", { name: "Open its listing" })).toBeNull();
  });

  it("on a product on sale the sheet also offers Open its listing (P4 First use)", async () => {
    render(<Harness onSale dto={placesDto([place({ state: "needs", needs: ["a barcode"] })])} />);
    fireEvent.click(await screen.findByRole("button", { name: /Amazon/ }));
    expect(await screen.findByRole("link", { name: "Open its listing" })).toHaveAttribute("href", "/org/org-1/products/d-1/listings/amazon");
  });

  it("more than five facts reads '+n more' in the row (P3 Long content)", async () => {
    render(<Harness dto={placesDto([place({ state: "needs", needs: ["a", "b", "c", "d", "e"], moreNeeds: 2 })])} />);
    expect(await screen.findByText("Needs a, b, c, d and e +2 more")).toBeInTheDocument();
  });

  it("Flipkart is listed, says it is made in Seller Hub, and explains it on tap (Q7)", async () => {
    render(<Harness dto={placesDto([place({ channel: "flipkart", label: "Flipkart", state: "made_in_hub" })])} />);
    fireEvent.click(await screen.findByRole("button", { name: /Flipkart/ }));
    expect(await screen.findByText("Flipkart products are made in Flipkart Seller Hub. Once it's there, Read again links it here.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Seller Hub" })).toHaveAttribute("href", CANT_TICK_COPY.hubUrl.flipkart);
  });

  it("a family member says it lists with its family and the sheet says to put the family on Amazon from its page (Q13)", async () => {
    render(<Harness dto={placesDto([place({ state: "family" })])} />);
    const row = await screen.findByRole("button", { name: /Amazon/ });
    expect(within(row).getByText("Lists with its family")).toBeInTheDocument();
    fireEvent.click(row);
    expect(await screen.findByText("Amazon lists a family together. Put it on sale here, then put the family on Amazon from its page.")).toBeInTheDocument();
  });

  it("no category offers Ask us, and the words are the signed-off ones (P4 Terminal)", async () => {
    render(<Harness dto={placesDto([place({ state: "no_category" })])} />);
    const row = await screen.findByRole("button", { name: /Amazon/ });
    expect(within(row).getByText("No Amazon category for this kind of product yet")).toBeInTheDocument();
    fireEvent.click(row);
    expect(await screen.findByText("Amazon has no category for this kind of product yet. Ask us to add one — we'll tell you when it's ready.")).toBeInTheDocument();
  });

  it("without the Channels plan Amazon carries a lock and the tap opens the plan sheet, never greyed out (A11, Q3)", async () => {
    plan.features = { channels: false, storefront: true, imageEnhancement: true };
    render(<Harness dto={placesDto([place({ state: "locked" })])} />);
    const row = await screen.findByRole("button", { name: /Amazon/ });
    expect(row).not.toBeDisabled();
    fireEvent.click(row);
    expect(await screen.findByText(/is part of the ₹699 plan/)).toBeInTheDocument();
  });

  it("one marketplace that could not be read says so with Try again; the rest stay (P3 Retryable)", async () => {
    render(<Harness dto={placesDto([place({ state: "unread" }), place({ channel: "flipkart", label: "Flipkart", state: "made_in_hub" })])} />);
    expect(await screen.findByText("Amazon: couldn't check just now")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Flipkart/ })).toBeInTheDocument();
  });

  it("a lapsed connection says it needs reconnecting with Go to Channels (P3 Terminal)", async () => {
    render(<Harness dto={placesDto([place({ state: "reconnect" })])} />);
    fireEvent.click(await screen.findByRole("button", { name: /Amazon/ }));
    expect(await screen.findByRole("link", { name: "Go to Channels" })).toHaveAttribute("href", "/org/org-1/channels");
  });

  it("nothing connected and no feed on: only the store, and Connect (P3 Empty)", async () => {
    render(<Harness dto={placesDto([])} />);
    expect(await screen.findByText(SELL_PLACES_COPY.connectLine)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Connect" })).toHaveAttribute("href", "/org/org-1/channels");
  });

  it("a feed row opens 'Feeds follow your shop's setting' with Go to Channels (P3 First use)", async () => {
    render(<Harness dto={placesDto([], [{ channel: "google", state: "not_in_feed", gap: "no_photo", outOfStock: false }])} />);
    fireEvent.click(await screen.findByRole("button", { name: "Not in Google Shopping's feed: no photo" }));
    expect(await screen.findByText("Feeds follow your shop's setting. Change it in Channels.")).toBeInTheDocument();
  });
});

describe("the ready card on Review (A1, A5, A10; P1, P5)", () => {
  it("shows the card with the photo, price, stock and what is unchecked, and Put on sale names Amazon (A1)", async () => {
    renderForm(readyDraft());
    expect(await screen.findByText("Ready to put on sale")).toBeInTheDocument();
    expect(screen.getByText("₹2,499 · 1 in stock")).toBeInTheDocument();
    expect(await screen.findAllByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com and Amazon" })).not.toHaveLength(0);
  });

  it("shows no card while something is missing, and the footer reads plain Put on sale (Q41)", () => {
    renderForm(readyDraft({ weight: 0 }));
    expect(screen.queryByText("Ready to put on sale")).toBeNull();
    expect(screen.getByRole("button", { name: "Put on sale" })).toBeInTheDocument();
    expect(reads.calls).toHaveLength(0);
  });

  it("Put on sale sends the ticked marketplace, and unticked sends none (A5)", async () => {
    renderForm(readyDraft());
    const [button] = await screen.findAllByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com and Amazon" });
    fireEvent.click(button);
    await waitFor(() => expect(api.of("putOnSale")).toHaveLength(1));
    expect(api.of("putOnSale")[0].body).toMatchObject({ channels: ["amazon"] });
  });

  it("Preview opens 'As buyers will see it' with the draft saved first, the note, and where it will sell (A2, P2)", async () => {
    renderForm(readyDraft());
    fireEvent.click(await screen.findByRole("button", { name: "Preview" }));
    expect(await screen.findByText("As buyers will see it")).toBeInTheDocument();
    expect(screen.getByText("Showing what's saved")).toBeInTheDocument();
    expect(screen.getByText("Where it will sell")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
  });

  it("Edit closes the preview and Back to preview brings it back (A7, R6)", async () => {
    renderForm(readyDraft());
    fireEvent.click(await screen.findByRole("button", { name: "Preview" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    await waitFor(() => expect(screen.queryByText("As buyers will see it")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Back to preview" }));
    expect(await screen.findByText("As buyers will see it")).toBeInTheDocument();
  });

  it("a marketplace still asking says Optional with Answer now and Later; Later removes it (P1)", async () => {
    reads.places = placesDto([place({ state: "needs", needs: ["a barcode"] })]);
    renderForm(readyDraft());
    expect(await screen.findByText("Optional: Amazon also asks for a barcode. Answer now, or any time later.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(screen.queryByText(/Optional: Amazon/)).toBeNull();
    // Put on sale is not stopped by it.
    expect(screen.getAllByRole("button", { name: "Put on sale · Bhendi-Bazaar.Com" }).length).toBeGreaterThan(0);
  });

  it("Put on sale never validates on the device: with the card showing, a missing field still goes to the server's sheet (R5)", async () => {
    api.next("putOnSale", api.missing(["weight"]));
    renderForm(readyDraft());
    const [button] = await screen.findAllByRole("button", { name: /^Put on sale · / });
    fireEvent.click(button);
    expect(await screen.findByText("Almost there")).toBeInTheDocument();
  });

  it("the places are read only once the draft holds the minimum (D8: no read for an unready draft)", async () => {
    renderForm(readyDraft({ name: "" }));
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(reads.calls).toHaveLength(0);
  });
});

describe("Preview on a product on sale (A2, Q12)", () => {
  it("opens from Review, saves nothing, reads the places from the values on screen and says when they differ (Q12)", async () => {
    renderForm(readyDraft({ isDraft: false, draftStep: null, productType: undefined } as never));
    fireEvent.click(screen.getAllByRole("tab", { name: /^Review/ })[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Preview" }));
    expect(await screen.findByText("As buyers will see it")).toBeInTheDocument();
    await waitFor(() => expect(reads.calls.some((c) => c.url.endsWith("/sell-places/preview") && c.method === "POST")).toBe(true));
    expect(api.calls).toEqual([]);
    // Ready rows are shown, not ticked: adding a marketplace later is the product page's.
    expect(await screen.findByText("Amazon")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
    // There is no Put on sale in a preview of a product already on sale.
    expect(screen.queryByRole("button", { name: /^Put on sale ·/ })).toBeNull();
  });
});

describe("the preview is a live side panel from lg (Q1, Q47; A2)", () => {
  it("Q1-L1: below lg there is no panel and Preview still opens the dialog", async () => {
    renderForm(readyDraft());
    expect(screen.queryByRole("complementary", { name: "Buyer preview" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Preview" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("Q1-L2: from lg the panel stands beside the form unopened, with the buyer's view and where it will sell, and no dialog", async () => {
    wide.desktop = true;
    renderForm(readyDraft());
    const panel = await screen.findByRole("complementary", { name: "Buyer preview" });
    expect(within(panel).getByText("As buyers will see it")).toBeInTheDocument();
    expect(within(panel).getByText("Emerald Abaya")).toBeInTheDocument();
    expect(await within(panel).findByText("Where it will sell")).toBeInTheDocument();
    expect(await within(panel).findByRole("checkbox", { name: /Amazon/ })).toBeChecked();
    expect(screen.queryByRole("dialog")).toBeNull();
    // The form is beside it: no Edit, no second Put on sale in the panel; the pinned footer stays the one primary.
    expect(within(panel).queryByRole("button", { name: "Edit" })).toBeNull();
    expect(within(panel).queryByRole("button", { name: /^Put on sale/ })).toBeNull();
  });

  it("Q1-L3: from lg the card's Preview button is not shown and Back to preview never appears", async () => {
    wide.desktop = true;
    renderForm(readyDraft());
    const preview = await screen.findByRole("button", { name: "Preview" });
    expect(preview.className).toContain("lg:hidden");
    expect(screen.queryByRole("button", { name: "Back to preview" })).toBeNull();
  });

  it("Q1-L6: from lg the places are read on a step before Review too, so the panel is live as the shop fills the form", async () => {
    wide.desktop = true;
    renderForm(readyDraft({ draftStep: "photos" } as never));
    const panel = await screen.findByRole("complementary", { name: "Buyer preview" });
    expect(await within(panel).findByRole("checkbox", { name: /Amazon/ })).toBeInTheDocument();
    expect(screen.getByTestId("step-title")).not.toHaveTextContent("Review");
  });

  it("Q1-L7: widening the window after Edit does not leave a Back to preview beside a live panel", async () => {
    const view = renderForm(readyDraft());
    fireEvent.click(await screen.findByRole("button", { name: "Preview" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("button", { name: "Back to preview" })).toBeInTheDocument();
    wide.desktop = true;
    fireEvent.click(screen.getAllByRole("tab", { name: /^Review/ })[0]);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Back to preview" })).toBeNull());
    view.unmount();
  });

  it("Q1-L4: from lg the pinned footer's Put on sale still goes to the server's sheet when something is missing (Q42)", async () => {
    wide.desktop = true;
    api.next("putOnSale", api.missing(["weight"]));
    renderForm(readyDraft());
    const footer = (await screen.findAllByRole("button", { name: /^Put on sale · / })).at(-1)!;
    fireEvent.click(footer);
    expect(await screen.findByText("Almost there")).toBeInTheDocument();
  });

  it("Q1-L5: a product on sale shows the panel from lg with its on-screen values, ticks nothing and saves nothing", async () => {
    wide.desktop = true;
    renderForm(readyDraft({ isDraft: false, draftStep: null, productType: undefined } as never));
    const panel = await screen.findByRole("complementary", { name: "Buyer preview" });
    await waitFor(() => expect(reads.calls.some((c) => c.url.endsWith("/sell-places/preview") && c.method === "POST")).toBe(true));
    expect(await within(panel).findByText("Amazon")).toBeInTheDocument();
    expect(within(panel).queryByRole("checkbox")).toBeNull();
    expect(api.calls).toEqual([]);
  });
});

describe("a live read never storms (Q1: one in flight, a trailing refresh)", () => {
  const Probe = ({ values, settleMs }: { values: { description: string }; settleMs: number }) => {
    const state = useSellPlaces({ orgId: "org-1", productId: "d-1", team: false, enabled: true, version: 1, settleMs, values: { categoryId: "c", kind: null, familyId: null, brandId: null, facts: {}, description: values.description, photos: [] } });
    return <output data-testid="n">{state.loading ? "loading" : "idle"}</output>;
  };
  const posts = () => reads.calls.filter((c) => c.method === "POST");

  it("Q1-R1: a burst of changes settles into one read of the newest values", async () => {
    vi.useFakeTimers();
    const view = render(<Probe values={{ description: "a" }} settleMs={800} />);
    for (const next of ["ab", "abc", "abcd"]) {
      await act(async () => void (await vi.advanceTimersByTimeAsync(200)));
      view.rerender(<Probe values={{ description: next }} settleMs={800} />);
    }
    expect(posts()).toHaveLength(0);
    await act(async () => void (await vi.advanceTimersByTimeAsync(900)));
    expect(posts()).toHaveLength(1);
    expect((posts()[0].body as { description: string }).description).toBe("abcd");
  });

  it("Q1-R2: a change while a read is in flight waits for it, then one trailing read goes with the newest values", async () => {
    vi.useFakeTimers();
    let release: (value: unknown) => void = () => undefined;
    reads.places = new Promise((resolve) => (release = resolve));
    const view = render(<Probe values={{ description: "a" }} settleMs={0} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
    expect(posts()).toHaveLength(1);
    view.rerender(<Probe values={{ description: "b" }} settleMs={0} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
    view.rerender(<Probe values={{ description: "c" }} settleMs={0} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(10)));
    // Well past the 5 s gap, the first read still holds the line.
    await act(async () => void (await vi.advanceTimersByTimeAsync(6_000)));
    expect(posts()).toHaveLength(1);
    reads.places = placesDto([place()]);
    await act(async () => void release(placesDto([place()])));
    await act(async () => void (await vi.advanceTimersByTimeAsync(6_000)));
    expect(posts()).toHaveLength(2);
    expect((posts()[1].body as { description: string }).description).toBe("c");
  });
});
