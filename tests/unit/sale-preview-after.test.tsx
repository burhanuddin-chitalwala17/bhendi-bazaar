/**
 * sale-preview U6: "On sale now" (P6), "Where it's selling" on the product page (P7) (A6, A8, A12 on screen). Routes are stubbed at
 * `apiRequest`; nothing reaches a network, a provider or a marketplace.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SellPlacesDTO } from "@server/channels/sell-places.types";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, useParams: () => ({ orgId: "org-1" }), usePathname: () => "/org/org-1/products/new" }));
const plan = vi.hoisted(() => ({ features: { channels: true } as Record<string, boolean> }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null, status: "unauthenticated" }) }));
vi.mock("@/components/subscriptions/plan-context", () => ({ useShopPlan: () => ({ shop: "Noor", features: plan.features }) }));
const net = vi.hoisted(() => ({ calls: [] as Array<{ url: string; method: string; body?: unknown }>, places: null as unknown, refusal: null as unknown, addFails: false }));
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<object>()),
  apiRequest: (url: string, init: { method?: string; body?: unknown } = {}) => {
    net.calls.push({ url, method: init.method ?? "GET", body: init.body });
    if (init.method === "POST" && net.addFails) return Promise.reject(new Error("down"));
    if (url.includes("/sell-places/refusal")) return Promise.resolve({ refusal: net.refusal });
    return Promise.resolve(init.method === "POST" ? { productId: "p-1", kept: ["amazon"], dropped: [] } : net.places);
  },
}));

const { SaleDone } = await import("@/components/shared/forms/product/SaleDone");
const { WhereSelling } = await import("@/components/channel/WhereSelling");

const sold = (over: Record<string, unknown> = {}) => ({ id: "p-1", slug: "emerald-abaya", name: "Emerald Abaya", price: 249_900, thumbnail: "", version: 4, stock: 3, ...over }) as never;
const status = (s: string, extra: Record<string, unknown> = {}) => ({ status: s, waiting: 0, issues: 0, at: null, nextCheckAt: null, ...extra });
const place = (over: Record<string, unknown> = {}) => ({ channel: "amazon", label: "Amazon", state: "ready", needs: [], moreNeeds: 0, status: null, ...over });
const dto = (marketplaces: unknown[], feeds: unknown[] = []): SellPlacesDTO => ({ productId: "p-1", marked: 0, marketplaces, feeds }) as never;

beforeEach(() => {
  net.calls.length = 0;
  net.places = dto([]);
  net.addFails = false;
  net.refusal = null;
  plan.features = { channels: true };
  router.push.mockReset();
  router.refresh.mockReset();
});

describe("P6 On sale now (A6)", () => {
  it("A6: with no marketplace it is the shop's link, Share and Copy, and one row: Bhendi-Bazaar.Com On sale", () => {
    render(<SaleDone product={sold()} orgId="org-1" team={false} onStartAnother={vi.fn()} />);
    expect(screen.getByText("On sale now")).toBeInTheDocument();
    expect(screen.getByText("Tell your customers")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share on WhatsApp" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "Where it's selling" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("On sale")).toBeInTheDocument();
    expect(net.calls).toHaveLength(0);
    expect(screen.queryByText(/turns it down/)).not.toBeInTheDocument();
  });

  it("A6: Copy link says Copied, and the link is built from the page's own origin", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<SaleDone product={sold()} orgId="org-1" team={false} onStartAnother={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument());
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/product/emerald-abaya`);
  });

  it("A6: a marketplace the sale started reads Pending until its listing answers, and the sale line says it stays on sale", async () => {
    render(<SaleDone product={sold({ channels: { kept: ["amazon"], dropped: [] } })} orgId="org-1" team={false} onStartAnother={vi.fn()} />);
    expect(screen.getByText("Pending · waiting for Amazon's answer")).toBeInTheDocument();
    expect(screen.getByText("We'll show the answer on this product.")).toBeInTheDocument();
    expect(screen.getByText("If Amazon turns it down, we'll show why on this product and what to fix. It stays on sale on Bhendi-Bazaar.Com either way.")).toBeInTheDocument();
    await waitFor(() => expect(net.calls.some((c) => c.url.endsWith("/sell-places"))).toBe(true));
  });

  it("A6: the listing's own state shows in today's words once it has one, and a turned-down listing offers Fix it in chat", async () => {
    net.places = dto([place({ status: status("attention", { issues: 2 }) })]);
    render(<SaleDone product={sold({ channels: { kept: ["amazon"], dropped: [] } })} orgId="org-1" team={false} onStartAnother={vi.fn()} />);
    expect(await screen.findByText("Needs attention · 2 problems")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Fix it in chat" })).toHaveAttribute("href", "/org/org-1/products/p-1/chat");
  });

  it("G-SP-2: a turned-down listing on the success screen says what the marketplace said and what to fix, then offers Fix it in chat", async () => {
    net.places = dto([place({ status: status("attention", { issues: 1 }) })]);
    net.refusal = { channel: "amazon", label: "Amazon", issues: [{ message: "Fabric is needed.", fact: "material" }, { message: "Pattern is needed.", fact: "pattern" }] };
    render(<SaleDone product={sold({ channels: { kept: ["amazon"], dropped: [] } })} orgId="org-1" team={false} onStartAnother={vi.fn()} />);
    expect(await screen.findByText("Amazon says: Fabric is needed.")).toBeInTheDocument();
    expect(screen.getByText("Amazon says: Pattern is needed.")).toBeInTheDocument();
    expect(screen.getByText("Fix material and pattern, and we'll send it again.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Fix it in chat" })).toBeInTheDocument();
  });

  it("G-SP-3: a refusal none of whose issues has a fact offers Open Amazon listing, not Fix it in chat", async () => {
    net.places = dto([place({ status: status("attention", { issues: 1 }) })]);
    net.refusal = { channel: "amazon", label: "Amazon", issues: [{ message: "Barcode isn't valid.", fact: null }] };
    render(<SaleDone product={sold({ channels: { kept: ["amazon"], dropped: [] } })} orgId="org-1" team={false} onStartAnother={vi.fn()} />);
    expect(await screen.findByText("Amazon says: Barcode isn't valid.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Fix it in chat" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Amazon listing" })).toHaveAttribute("href", "/org/org-1/products/p-1/listings/amazon");
  });

  it("G-SP-2b: on the product page the refusal also says what to fix and we'll send it again", () => {
    const refusal = { channel: "amazon" as const, label: "Amazon", issues: [{ message: "Brand is needed.", fact: "brand" }] };
    render(<WhereSelling orgId="org-1" productId="p-1" productName="Abaya" places={dto([place({ status: status("attention", { issues: 1 }) })])} refusals={{ amazon: refusal }} details={null} />);
    expect(screen.getByText("Fix brand, and we'll send it again.")).toBeInTheDocument();
  });

  it("A12: a choice of pages reads as a choice with Choose, never as a failure", async () => {
    net.places = dto([place({ status: status("choose_page") })]);
    render(<SaleDone product={sold({ channels: { kept: ["amazon"], dropped: [] } })} orgId="org-1" team={false} onStartAnother={vi.fn()} />);
    expect(await screen.findByText("Amazon has pages like this — choose one or make a new page.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Choose" })).toHaveAttribute("href", "/org/org-1/products/p-1/listings/amazon/new");
    expect(screen.queryByText(/Needs attention/)).not.toBeInTheDocument();
  });

  it("A6: a marketplace dropped at the sale says why on its own row, and the sale stands (P5 Stale)", () => {
    render(<SaleDone product={sold({ channels: { kept: [], dropped: [{ channel: "amazon", reason: "reconnect" }] } })} orgId="org-1" team={false} onStartAnother={vi.fn()} />);
    expect(screen.getByText("Not sent to Amazon: Amazon needs reconnecting.")).toBeInTheDocument();
    expect(screen.getByText("On sale now")).toBeInTheDocument();
  });

  it("Q41/Q42: zero stock keeps its line on the success screen", () => {
    render(<SaleDone product={sold({ stock: 0 })} orgId="org-1" team={false} onStartAnother={vi.fn()} />);
    expect(screen.getByText("Stock is 0 — it shows as out of stock until you add some.")).toBeInTheDocument();
  });

  it("Q8: Add another product, Copy this one and Back to products; no View product", () => {
    const another = vi.fn();
    render(<SaleDone product={sold()} orgId="org-1" team={false} onStartAnother={another} />);
    expect(screen.queryByRole("button", { name: "View product" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add another product" }));
    expect(another).toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith("/org/org-1/products/new");
    fireEvent.click(screen.getByRole("button", { name: "Copy this one" }));
    expect(router.push).toHaveBeenCalledWith("/org/org-1/products/new?copyFrom=p-1");
    fireEvent.click(screen.getByRole("button", { name: "Back to products" }));
    expect(router.push).toHaveBeenCalledWith("/org/org-1/products");
  });
});

describe("P7 Where it's selling (A8, A12)", () => {
  const view = (places: SellPlacesDTO | null, refusals = {}, extra: Record<string, unknown> = {}) =>
    render(<WhereSelling orgId="org-1" productId="p-1" productName="Emerald Abaya" places={places} refusals={refusals} details={<div>linked details</div>} {...extra} />);

  it("replaces On marketplaces: Bhendi-Bazaar.Com On sale, and with nothing connected the Connect line", () => {
    view(dto([]));
    expect(screen.getByRole("heading", { name: "Where it's selling" })).toBeInTheDocument();
    expect(screen.queryByText("On marketplaces")).not.toBeInTheDocument();
    expect(screen.getByText("Sell on Amazon too? Connect it in Channels.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Connect" })).toHaveAttribute("href", "/org/org-1/channels");
  });

  it("A8: a ready marketplace not yet started reads Not on Amazon yet and Add it starts it, then the page is read again", async () => {
    view(dto([place()]));
    expect(screen.getByText("Not on Amazon yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add it" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(net.calls.find((c) => c.method === "POST")).toMatchObject({ url: "/api/org/org-1/products/p-1/sell-places", body: { channels: ["amazon"] } });
  });

  it("the team's Add it needs a reason, blocks an empty one, and sends it to the admin route (sale-preview Q-reason)", async () => {
    render(<WhereSelling orgId="org-1" productId="p-1" productName="Emerald Abaya" places={dto([place()])} refusals={{}} details={null} team />);
    fireEvent.click(screen.getByRole("button", { name: "Add it" }));
    expect(screen.getByText("Say why: the shop reads it beside the change.")).toBeInTheDocument();
    expect(net.calls.filter((c) => c.method === "POST")).toHaveLength(0);
    fireEvent.change(screen.getByLabelText(/Why \(the shop will read this\)/), { target: { value: "Shop asked us to" } });
    fireEvent.click(screen.getByRole("button", { name: "Add it" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(net.calls.find((c) => c.method === "POST")).toMatchObject({ url: "/api/admin/products/p-1/sell-places", body: { channels: ["amazon"], reason: "Shop asked us to" } });
  });

  it("the shop's own Add it has no reason box", () => {
    view(dto([place()]));
    expect(screen.queryByLabelText(/Why \(the shop will read this\)/)).toBeNull();
  });

  it("A8: a failed add says so and leaves the row to try again", async () => {
    net.addFails = true;
    view(dto([place()]));
    fireEvent.click(screen.getByRole("button", { name: "Add it" }));
    expect(await screen.findByText("Couldn't add Amazon just now. Try again.")).toBeInTheDocument();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("A8: a marketplace that still needs facts opens the can't-tick sheet with Answer in chat and Open its listing", () => {
    view(dto([place({ state: "needs", needs: ["a barcode", "the brand"] })]));
    fireEvent.click(screen.getByRole("button", { name: "Add it" }));
    expect(screen.getByText("Amazon needs a barcode and the brand before it can be ticked.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Answer in chat" })).toHaveAttribute("href", "/org/org-1/products/p-1/chat");
    expect(screen.getByRole("link", { name: "Open its listing" })).toHaveAttribute("href", "/org/org-1/products/p-1/listings/amazon");
    expect(net.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("A8: without the Channels plan Add it is a lock that opens the plan sheet, and adds nothing", () => {
    plan.features = { channels: false };
    view(dto([place({ state: "locked" })]));
    fireEvent.click(screen.getByRole("button", { name: "Add it" }));
    expect(net.calls.filter((c) => c.method === "POST")).toHaveLength(0);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("A12: a turned-down listing shows Amazon says, Fix it in chat for a reason with a fact, Open Amazon listing, and that the sale stands", () => {
    const refusal = { channel: "amazon", label: "Amazon", issues: [{ message: "Brand is needed.", fact: "brand" }] };
    view(dto([place({ status: status("attention", { issues: 1 }) })]), { amazon: refusal });
    expect(screen.getByText("Needs attention · 1 problem")).toBeInTheDocument();
    expect(screen.getByText("Amazon says: Brand is needed.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Fix it in chat" })).toHaveAttribute("href", "/org/org-1/products/p-1/chat");
    expect(screen.getByRole("link", { name: "Open Amazon listing" })).toHaveAttribute("href", "/org/org-1/products/p-1/listings/amazon");
    expect(screen.getByText("Buyers can still find and buy it on Bhendi-Bazaar.Com. A marketplace problem never takes it off sale here.")).toBeInTheDocument();
  });

  it("A12: a refusal only the team can fix has no Fix it in chat", () => {
    const refusal = { channel: "amazon", label: "Amazon", issues: [{ message: "Barcode isn't valid.", fact: null }] };
    view(dto([place({ status: status("attention", { issues: 1 }) })]), { amazon: refusal });
    expect(screen.queryByRole("link", { name: "Fix it in chat" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Amazon listing" })).toBeInTheDocument();
  });

  it("Q9: a choice of pages shows Choose here until made", () => {
    view(dto([place({ status: status("choose_page") })]));
    expect(screen.getByText("Amazon has pages like this — choose one or make a new page.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Choose" })).toHaveAttribute("href", "/org/org-1/products/p-1/listings/amazon/new");
  });

  it("each feed: included, off with Go to Channels, or left out with why", () => {
    view(dto([], [
      { channel: "google", state: "included", gap: null, outOfStock: false },
      { channel: "meta", state: "off", gap: null, outOfStock: false },
    ]));
    expect(screen.getByText("Google Shopping")).toBeInTheDocument();
    expect(screen.getByText("included")).toBeInTheDocument();
    expect(screen.getByText("Off in your shop's settings")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Channels" })).toBeInTheDocument();
  });

  it("a read that failed still shows the store row and the linked details, never an error page", () => {
    view(null);
    expect(screen.getByText("Bhendi-Bazaar.Com")).toBeInTheDocument();
    expect(screen.getByText("linked details")).toBeInTheDocument();
  });

  it("a marketplace whose state could not be read says so on its own row", () => {
    view(dto([place({ state: "unread" })]));
    expect(screen.getByText("Amazon: couldn't check just now")).toBeInTheDocument();
  });
});
