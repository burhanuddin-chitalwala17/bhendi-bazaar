/**
 * The form on a draft (listing-drafts U10): autosave, the save line, the offline queue, conflict, Put on sale with its
 * sheets, and where a draft opens. Each test name carries the acceptance id it closes. The gallery and the draft routes
 * are stubbed; the server's own rules are pinned in tests/integration/product-drafts-commands.test.ts.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
import type { ProductDetails } from "@/components/product/console/types";
import { draftApi } from "../helpers/draft-api";
import { createDraftStore, memoryBackend } from "@/lib/offline/draft-store";

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ orgId: "org-1" }),
  usePathname: () => "/org/org-1/products/new",
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/product/product-media-manager", () => ({
  ProductMediaManager: ({ onChange }: { onChange: (media: unknown[]) => void }) => (
    <button type="button" onClick={() => onChange([{ kind: "IMAGE", ref: "https://cdn.example.com/1.jpg", isThumbnail: true, slot: null }])}>
      stub: add a cover photo
    </button>
  ),
}));
const api = draftApi();
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<object>()), apiRequest: (url: string, init: never) => api.handler(url, init) }));
const batch = vi.fn();
vi.mock("@/lib/image/upload-batch", () => ({ uploadBatch: (...args: unknown[]) => batch(...args) }));
if (!URL.createObjectURL) URL.createObjectURL = () => "blob:x";
if (!URL.revokeObjectURL) URL.revokeObjectURL = () => undefined;

const { ProductForm } = await import("@/components/shared/forms/product");
const { AUTOSAVE_QUIET_MS } = await import("@/components/shared/forms/product/useDraftAutosave");

const org = { id: "org-1", name: "Noor Attar House", code: "NOOR", handle: "noor" };
const location = { id: "loc-1", name: "Shop", city: "Mumbai", pincode: "400003", isActive: true };
const stepTitle = () => screen.getByTestId("step-title").textContent;
const chip = (label: string) => {
  const name = new RegExp(`^${label.replace("&", "\\&")}`);
  return screen.queryAllByRole("tab", { name })[0] ?? screen.getAllByRole("button", { name })[0];
};

let online = true;
let store = createDraftStore(memoryBackend());

function renderNew(extra: Record<string, unknown> = {}) {
  return render(
    <ProductForm
      categories={[{ id: "cat-1", name: "Abaya" }]}
      orgs={[org]}
      locations={[location]}
      onSubmit={vi.fn() as never}
      onCancel={vi.fn()}
      uploadEndpoints={{ token: "/t", confirm: "/c" }}
      {...extra}
    />,
  );
}

const draftProduct = (over: Partial<ProductDetails> = {}): ProductDetails => ({
  id: "d-1", slug: "", name: "Emerald Abaya", description: "", price: 0, currency: "INR", category: { id: "", name: "" }, tags: [], flags: [], stock: 0,
  lowStockThreshold: 10, weight: 0, media: [{ id: "m1", kind: "IMAGE", ref: "https://cdn.example.com/1.jpg", isThumbnail: true, slot: null } as never, { id: "m2", kind: "IMAGE", ref: "https://cdn.example.com/2.jpg", isThumbnail: false, slot: null } as never],
  thumbnail: "https://cdn.example.com/1.jpg", org, stockLocations: [], createdAt: new Date(), version: 3, lastEditedAt: new Date(), lastEditedBy: "Aamir", teamEditedAt: null,
  isDraft: true, draftStep: "what", ...over,
});

const typeName = (value: string) => {
  fireEvent.click(chip("What it is"));
  fireEvent.change(screen.getByLabelText(/^Name/), { target: { value } });
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  api.reset();
  router.push.mockReset();
  batch.mockReset();
  online = true;
  store = createDraftStore(memoryBackend());
  localStorage.clear();
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
});
afterEach(() => vi.useRealTimers());

describe("the save line (spec R1, A1)", () => {
  it("says 'Saved as you go once you start' on a new product and makes no draft by opening it (spec R1, A10)", () => {
    renderNew();
    expect(screen.getByText("Saved as you go once you start")).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(10_000));
    expect(api.calls).toEqual([]);
  });

  it("the first change makes the draft after three quiet seconds and the line reads 'Draft saved just now' (spec A1)", async () => {
    renderNew();
    typeName("Emerald Abaya");
    act(() => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS - 100));
    expect(api.of("create")).toHaveLength(0);
    await act(async () => void vi.advanceTimersByTime(200));
    await waitFor(() => expect(api.of("create")).toHaveLength(1));
    expect(api.of("create")[0].body).toMatchObject({ name: "Emerald Abaya", draftStep: "what" });
    expect(await screen.findByText("Draft saved just now")).toBeInTheDocument();
    // The seller's typing stays, and later saves go to the draft the first one made, on the version it returned.
    expect(screen.getByLabelText(/^Name/)).toHaveValue("Emerald Abaya");
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft" } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    await waitFor(() => expect(api.of("save")).toHaveLength(1));
    expect(api.of("save")[0].url).toMatch(/\/d-1\/draft$/);
    expect(api.of("save")[0].body).toMatchObject({ description: "Soft", seenVersion: 1 });
    expect(api.of("save")[0].body).not.toHaveProperty("name");
  });

  it("the line never wraps and is never a spinner over the form", async () => {
    renderNew();
    typeName("Emerald Abaya");
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    const line = await screen.findByText("Draft saved just now");
    expect(line.className).toContain("truncate");
  });

  it("a draft opens at the step the seller last left, with its photos and name (spec A1, Q15)", () => {
    renderNew({ product: draftProduct({ draftStep: "price" }) });
    expect(stepTitle()).toBe("Price & stock");
    fireEvent.click(chip("What it is"));
    expect(screen.getByLabelText(/^Name/)).toHaveValue("Emerald Abaya");
  });

  it("a draft with no step left opens at the first step holding something missing (Q15)", () => {
    renderNew({ product: draftProduct({ draftStep: null, name: "Emerald Abaya", description: "Soft", category: { id: "cat-1", name: "Abaya" } }) });
    expect(stepTitle()).toBe("Price & stock");
  });
});

describe("Put on sale (spec A3, A5)", () => {
  it("with weight missing it lists Packed weight, opens that step and focuses the field; the product stays a draft (spec A3)", async () => {
    api.next("putOnSale", api.missing(["weight"]));
    renderNew({ product: draftProduct({ name: "Emerald Abaya", description: "Soft", price: 249_900, category: { id: "cat-1", name: "Abaya" }, stockLocations: [{ orgAddressId: "loc-1", locationName: "Shop", quantity: 1 }], draftStep: "review" }) });
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    expect(await screen.findByText("Almost there")).toBeInTheDocument();
    expect(screen.getByText("Buyers need 1 more thing before this can go on sale on Bhendi-Bazaar.Com.")).toBeInTheDocument();
    expect(screen.getByText(/so shipping can be priced/)).toBeInTheDocument();
    expect(stepTitle()).toBe("Price & stock");
    fireEvent.click(screen.getByRole("button", { name: "Go to Packed weight" }));
    await waitFor(() => expect(screen.queryByText("Almost there")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Weight after packaging/)));
    // Filling it does not reopen the sheet; Put on sale again re-checks (S3 Success).
    fireEvent.change(screen.getByLabelText(/^Weight after packaging/), { target: { value: "0.3" } });
    expect(screen.queryByText("Almost there")).toBeNull();
    expect(screen.queryByText("On sale now")).toBeNull();
  });

  it("with the shop's pickup address missing the Stock line says where it is kept (S3 Refused no address)", async () => {
    api.next("putOnSale", api.missing(["stock"], "no_pickup_address"));
    renderNew({ product: draftProduct({ name: "Emerald Abaya", draftStep: "review" }) });
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    expect(await screen.findByText(/Where is this kept\? Add your shop address once\./)).toBeInTheDocument();
  });

  it("Go to Stock with no address opens the pickup address sheet (S3 Refused no address)", async () => {
    api.next("putOnSale", api.missing(["stock"], "no_pickup_address"));
    renderNew({ product: draftProduct({ name: "Emerald Abaya", draftStep: "review" }), locations: [] });
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    fireEvent.click(await screen.findByRole("button", { name: "Go to Stock" }));
    expect(await screen.findByText("Add pickup address")).toBeInTheDocument();
  });

  it("everything typed is saved first, then the command goes on the version that save returned (spec R5)", async () => {
    renderNew({ product: draftProduct({ name: "Emerald Abaya", draftStep: "review" }) });
    fireEvent.click(chip("What it is"));
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft" } });
    fireEvent.click(chip("Review"));
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    await waitFor(() => expect(api.of("putOnSale")).toHaveLength(1));
    const order = api.calls.map((call) => call.kind);
    expect(order.indexOf("save")).toBeLessThan(order.indexOf("putOnSale"));
    const lastSave = api.of("save").at(-1)!;
    expect(lastSave.body).toMatchObject({ description: "Soft" });
    expect(api.of("putOnSale")[0].body).toMatchObject({ seenVersion: Number(lastSave.body.seenVersion) + 1 });
  });

  it("with stock at zero it says so on the success screen, and works (spec A5, Q17)", async () => {
    api.next("putOnSale", { status: "onSale", product: { id: "d-1", slug: "emerald-abaya", name: "Emerald Abaya", price: 249_900, thumbnail: "x", version: 4, stock: 0 } });
    renderNew({ product: draftProduct({ draftStep: "review" }) });
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    expect(await screen.findByText("On sale now")).toBeInTheDocument();
    expect(screen.getByText("Stock is 0 — it shows as out of stock until you add some.")).toBeInTheDocument();
    // Never a confirmation to tap through: the only buttons are the screen's own actions (Q17).
    expect(screen.queryByRole("button", { name: /confirm|are you sure/i })).toBeNull();
  });

  it("zero stock is never asked of the seller on Review before they tap (Q17)", () => {
    renderNew({ product: draftProduct({ draftStep: "review" }) });
    expect(screen.queryByText("Stock is 0 — it shows as out of stock until you add some.")).toBeNull();
  });

  it("a double tap is one command (A8)", async () => {
    let finish: (value: unknown) => void = () => undefined;
    api.next("putOnSale", () => new Promise((resolve) => (finish = resolve)));
    renderNew({ product: draftProduct({ draftStep: "review" }) });
    const button = screen.getByRole("button", { name: "Put on sale" });
    fireEvent.click(button);
    await waitFor(() => expect(api.of("putOnSale")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Putting on sale…" }));
    expect(api.of("putOnSale")).toHaveLength(1);
    expect(document.body.querySelectorAll("[disabled]")).toHaveLength(0);
    finish({ status: "onSale", product: { id: "d-1", slug: "s", name: "n", price: 1, thumbnail: "x", version: 4, stock: 1 } });
  });

  it("a failure says so under the button with Try again, and the draft is safe (ux S4 Retryable)", async () => {
    api.next("putOnSale", new ApiError("Boom", 500));
    renderNew({ product: draftProduct({ draftStep: "review" }) });
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    expect(await screen.findByText("Couldn't put it on sale just now. Your draft is saved. Try again.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.of("putOnSale")).toHaveLength(2));
  });

  it("a timeout says it may already be on sale and offers Check Products (ux S4 Slow)", async () => {
    api.next("putOnSale", new ApiError("This is taking too long, and it may still go through. Refresh to check before trying again.", 0));
    renderNew({ product: draftProduct({ draftStep: "review" }) });
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    expect(await screen.findByText("Still waiting. It may already be on sale — check Products before trying again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check Products" })).toBeInTheDocument();
  });

  it("on sale already elsewhere: 'This is already on sale.' with View product (ux S4 Refused)", async () => {
    api.next("putOnSale", new ApiError("This is already on sale.", 409));
    renderNew({ product: draftProduct({ draftStep: "review" }) });
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    expect(await screen.findByText("This is already on sale.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View product" })).toBeInTheDocument();
  });

  it("a team Put on sale says 'Put on sale for shop' and will not go without a reason (Q22)", async () => {
    renderNew({ team: { shopName: org.name }, product: undefined });
    fireEvent.click(chip("Review"));
    fireEvent.click(screen.getByRole("button", { name: "Put on sale for shop" }));
    expect(await screen.findByText("Say why — the shop will read it.")).toBeInTheDocument();
    expect(api.of("putOnSale")).toHaveLength(0);
  });
});

describe("no connection (spec A14, Q16)", () => {
  it("offline, typing shows 'Not saved yet — we'll keep trying.' and waits on the device; it goes when the connection returns (spec A14)", async () => {
    online = false;
    renderNew();
    fireEvent.click(chip("What it is"));
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft velvet" } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    expect(await screen.findByText("Not saved yet — we'll keep trying.")).toBeInTheDocument();
    expect(screen.getByText("Your typing waits on this phone.")).toBeInTheDocument();
    expect(api.calls).toEqual([]);

    online = true;
    await act(async () => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(api.of("create")).toHaveLength(1));
    expect(api.of("create")[0].body).toMatchObject({ description: "Soft velvet" });
    expect(await screen.findByText("Draft saved just now")).toBeInTheDocument();
  });

  it("a create that timed out is retried with the same client id, so a draft that did land is not made twice (review: idempotency)", async () => {
    api.next("create", new ApiError("Request timed out.", 0, [], true));
    renderNew();
    typeName("Emerald Abaya");
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    await waitFor(() => expect(api.of("create")).toHaveLength(1));
    await act(async () => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(api.of("create")).toHaveLength(2));
    const [first, second] = api.of("create").map((call) => (call.body as { clientId?: string }).clientId);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toBe(first);
  });

  it("a photo added offline is 'Waiting to upload' and the line counts it; both go when the signal returns (spec A14)", async () => {
    online = false;
    batch.mockResolvedValue({ urls: ["https://cdn.example.com/a.jpg"], assetIds: [null], failed: [], firstError: null, reused: 0 });
    renderNew();
    const input = document.querySelector('input[type="file"][accept="image/*"][multiple].hidden') as HTMLInputElement;
    expect(input).not.toBeNull();
    await act(async () => void fireEvent.change(input, { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } }));
    expect(await screen.findByText("Waiting to upload")).toBeInTheDocument();
    fireEvent.click(chip("What it is"));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Abaya" } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    expect(await screen.findByText("Your typing and 1 photo wait on this phone.")).toBeInTheDocument();

    online = true;
    await act(async () => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(batch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText("Waiting to upload")).toBeNull());
    await waitFor(() => expect(api.of("create")).toHaveLength(1));
    await waitFor(() => expect(api.merged().media).toEqual([expect.objectContaining({ ref: "https://cdn.example.com/a.jpg" })]));
  });

  it("Put on sale while offline waits with the screen open and goes when the connection is back (Q16)", async () => {
    renderNew({ product: draftProduct({ draftStep: "review" }) });
    online = false;
    fireEvent.click(chip("What it is"));
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft" } });
    fireEvent.click(chip("Review"));
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    expect(await screen.findByText("You're offline. This goes on sale when the connection is back — keep this screen open.")).toBeInTheDocument();
    expect(api.of("putOnSale")).toHaveLength(0);

    online = true;
    await act(async () => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(api.of("putOnSale")).toHaveLength(1));
    expect(await screen.findByText("On sale now")).toBeInTheDocument();
  });

  it("Cancel ends the wait and nothing goes on sale later (Q16)", async () => {
    renderNew({ product: draftProduct({ draftStep: "review" }) });
    online = false;
    fireEvent.click(chip("What it is"));
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft" } });
    fireEvent.click(chip("Review"));
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    online = true;
    await act(async () => void window.dispatchEvent(new Event("online")));
    await act(async () => void vi.advanceTimersByTime(5000));
    expect(api.of("putOnSale")).toHaveLength(0);
  });

  it("leaving the screen cancels a waiting Put on sale (Q16)", async () => {
    const view = renderNew({ product: draftProduct({ draftStep: "review" }) });
    online = false;
    fireEvent.click(chip("What it is"));
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft" } });
    fireEvent.click(chip("Review"));
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    await screen.findByText(/You're offline\./);
    view.unmount();
    online = true;
    await act(async () => void window.dispatchEvent(new Event("online")));
    await act(async () => void vi.advanceTimersByTime(5000));
    expect(api.of("putOnSale")).toHaveLength(0);
  });
});

describe("a refused field (spec R15)", () => {
  it("the reason shows at the SKU, the line says '1 to fix · Show' and the typing stays (spec A14, R15)", async () => {
    const refusal = 'KUR-014 is already used by "Rayon dupatta" in your shop. Pick another, or leave it empty.';
    api.refuseWhen((call) => call.body.sku === "KUR-014", new ApiError(refusal, 409, [{ path: "sku", message: refusal }]));
    renderNew({ product: draftProduct({ draftStep: "price" }) });
    fireEvent.click(chip("More options"));
    fireEvent.change(screen.getByLabelText("SKU (your own code)"), { target: { value: "KUR-014" } });
    fireEvent.change(screen.getByLabelText(/^MRP \(₹\)/), { target: { value: "899" } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    expect(await screen.findByText(refusal)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Not saved — 1 to fix · Show" })).toBeInTheDocument();
    expect(screen.getByLabelText("SKU (your own code)")).toHaveValue("KUR-014");
    // Only the refused field waits: the price went at once without it.
    await waitFor(() => expect(api.of("save").some((call) => call.body.price === 899 && !("sku" in call.body))).toBe(true));
    // Editing the field again clears its refusal and sends it afresh.
    fireEvent.change(screen.getByLabelText("SKU (your own code)"), { target: { value: "KUR-015" } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    await waitFor(() => expect(api.of("save").some((call) => call.body.sku === "KUR-015")).toBe(true));
    await waitFor(() => expect(screen.queryByText(refusal)).toBeNull());
  });
});

describe("two phones (spec A15)", () => {
  it("a stale save shows who changed it and when, the newest copy and the seller's own changes marked 'Your change' (spec A15)", async () => {
    const words = "Aamir changed this product 2 min ago. You're seeing the newest copy, with your own changes put back and marked. Check them, then carry on.";
    api.next("save", new ApiError(words, 409, [{ path: "seenVersion", message: words }]));
    const product = draftProduct({ draftStep: "price", price: 100_000 });
    const view = renderNew({ product });
    fireEvent.change(screen.getByLabelText(/^MRP \(₹\)/), { target: { value: "899" } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalled();

    // The page refreshes with the newest copy (another price); the seller's own price is laid back over it, marked.
    view.rerender(
      <ProductForm categories={[{ id: "cat-1", name: "Abaya" }]} orgs={[org]} locations={[location]} onSubmit={vi.fn() as never} onCancel={vi.fn()} uploadEndpoints={{ token: "/t", confirm: "/c" }}
        product={{ ...product, version: 5, price: 120_000 }} />,
    );
    await waitFor(() => expect(screen.getByLabelText(/^MRP \(₹\)/)).toHaveValue(899));
    expect(screen.getByText("Your change")).toBeInTheDocument();
    // Carrying on: the next save goes through on the newest version.
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    await waitFor(() => expect(api.of("save").at(-1)?.body).toMatchObject({ price: 899, seenVersion: 5 }));
    await waitFor(() => expect(screen.queryByText(words)).toBeNull());
    expect(screen.queryByText("Your change")).toBeNull();
  });

  it("a draft removed elsewhere says so with Back to drafts (ux S2 Refused)", async () => {
    api.next("save", new ApiError("This draft was removed on another device.", 404));
    renderNew({ product: draftProduct({ draftStep: "what" }) });
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Renamed" } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    expect(await screen.findByText("This draft was removed on another device.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to drafts" }));
    expect(router.push).toHaveBeenCalledWith("/org/org-1/products?shelf=drafts");
  });

  it("a draft put on sale elsewhere says so with Open product, which keeps these changes as the edit's device draft (R10)", async () => {
    api.next("save", new ApiError("This was put on sale on another device. Your changes here aren't saved yet.", 409));
    renderNew({ product: draftProduct({ draftStep: "what" }) });
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Renamed" } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    expect(await screen.findByText("This was put on sale on another device. Your changes here aren't saved yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open product" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/org/org-1/products/d-1/edit"));
  });
});

describe("a draft keeps its server copy only (ux S2: not on a draft)", () => {
  it("has no device draft notice and no 'Leave without saving?' sheet: the server holds it", async () => {
    renderNew({ product: draftProduct({ draftStep: "what" }) });
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Renamed" } });
    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(localStorage.getItem("product-edit-draft:d-1")).toBeNull();
    expect(localStorage.getItem("product-creation-form-draft")).toBeNull();
    expect(screen.queryByText("Leave without saving?")).toBeNull();
    // Closing the tab is not stopped either: nothing typed is at risk (ux S2).
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
  });
});

describe("review fixes", () => {
  it("editing a product on sale makes no draft call and queues nothing on the device (spec A8)", async () => {
    renderNew({ product: draftProduct({ isDraft: false, draftStep: null, price: 100_000 }) });
    fireEvent.change(screen.getByLabelText(/^MRP \(₹\)/), { target: { value: "899" } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    window.dispatchEvent(new Event("pagehide"));
    expect(api.calls).toEqual([]);
    expect(await store.load("d-1")).toEqual({ changes: {}, photos: [] });
  });

  it("a connected device whose request fails shows Try again and does not loop (Q16)", async () => {
    // Every request fails as a dead connection does, while the browser still believes it is online.
    for (let n = 0; n < 4; n += 1) api.next("save", new ApiError("You seem to be offline. Check your connection and try again.", 0));
    renderNew({ product: draftProduct({ draftStep: "review" }) });
    fireEvent.click(chip("What it is"));
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Soft" } });
    fireEvent.click(chip("Review"));
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    expect(await screen.findByText("Couldn't put it on sale just now. Your draft is saved. Try again.")).toBeInTheDocument();
    await act(async () => void vi.advanceTimersByTime(3000));
    expect(api.of("putOnSale")).toHaveLength(0);
    expect(screen.queryByText(/You're offline\./)).toBeNull();
  });

  it("a refusal on a nested path lands on its field instead of retrying as if offline (R15)", async () => {
    const message = "Stock cannot be negative";
    api.next("save", new ApiError(message, 400, [{ path: "stockLocations.0.quantity", message }]));
    renderNew({ product: draftProduct({ draftStep: "price" }) });
    fireEvent.change(screen.getByLabelText(/^MRP \(₹\)/), { target: { value: "899" } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    await waitFor(() => expect(screen.queryByText("Not saved yet — we'll keep trying.")).toBeNull());
    expect(screen.getByRole("button", { name: "Not saved — 1 to fix · Show" })).toBeInTheDocument();
  });

  it("passing through the stock box without typing records no stock (R4, A5)", async () => {
    renderNew({ product: draftProduct({ draftStep: "price", stockLocations: [] }) });
    const box = screen.getByLabelText("Stock at Shop");
    fireEvent.focus(box);
    fireEvent.blur(box);
    // The hidden location field is registered as stockLocations.0.orgAddressId and is not a quantity.
    fireEvent.input(document.querySelector('input[name="stockLocations.0.orgAddressId"]') as HTMLInputElement, { target: { value: "loc-1" } });
    fireEvent.change(screen.getByLabelText(/^MRP \(₹\)/), { target: { value: "899" } });
    await act(async () => void vi.advanceTimersByTime(AUTOSAVE_QUIET_MS + 100));
    await waitFor(() => expect(api.of("save")).toHaveLength(1));
    expect(api.of("save")[0].body).not.toHaveProperty("stockLocations");
  });
});
