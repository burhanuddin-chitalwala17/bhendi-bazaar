/**
 * A valid new product through the steps (product-form U1): a server refusal on a field opens the
 * step that holds it, and "Add another" keeps a pickup location added while the form was open.
 * The gallery and location seams are stubbed: their own rules are pinned in product-form-steps.
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "@/lib/api-error";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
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
vi.mock("@/components/org/location-form", () => ({
  LocationForm: ({ onDone }: { onDone: (location: unknown) => void }) => (
    <form onSubmit={(event) => { event.preventDefault(); onDone({ id: "loc-2", name: "Godown", city: "Mumbai", pincode: "400009", isActive: true }); }}>
      <button type="submit">stub: save location</button>
    </form>
  ),
}));

import { draftApi } from "../helpers/draft-api";

const api = draftApi();
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<object>()), apiRequest: (url: string, init: never) => api.handler(url, init) }));

const { ProductForm } = await import("@/components/shared/forms/product");
const org = { id: "org-1", name: "Noor Attar House", code: "NOOR", handle: "noor" };
const stepTitle = () => screen.getByTestId("step-title").textContent;
const chip = (label: string) => screen.getAllByRole("button", { name: new RegExp(`^${label.replace("&", "\\&")}`) })[0];

function renderForm(locations = [{ id: "loc-1", name: "Shop", city: "Mumbai", pincode: "400003", isActive: true }]) {
  render(
    <ProductForm
      categories={[{ id: "cat-1", name: "Abaya" }]}
      orgs={[org]}
      locations={locations}
      onSubmit={vi.fn() as never}
      onCancel={vi.fn()}
      uploadEndpoints={{ presign: "/p", confirm: "/c" } as never}
    />,
  );
}

async function fillValidProduct() {
  fireEvent.click(chip("Photos and video"));
  fireEvent.click(screen.getByRole("button", { name: "stub: add a cover photo" }));
  fireEvent.click(chip("What it is"));
  fireEvent.click(screen.getByRole("button", { name: /^Category/ }));
  fireEvent.click((await screen.findAllByRole("button", { name: "Abaya" }))[0]);
  fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Emerald Abaya" } });
  fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "A soft emerald abaya." } });
  fireEvent.click(chip("Price & stock"));
  fireEvent.change(screen.getByLabelText(/^Price \(₹\)/), { target: { value: "2499" } });
  fireEvent.change(screen.getByLabelText(/^Packed weight/), { target: { value: "0.6" } });
  fireEvent.click(chip("Review"));
}

describe("saving a new product", () => {
  it("opens Price & stock and More options when the server refuses the SKU (spec R4, Q5, R15; ux Refused)", async () => {
    const refusal = 'KUR-014 is already used by "Rayon dupatta" in your shop. Pick another, or leave it empty.';
    api.calls.length = 0;
    // A save naming that SKU is refused and writes nothing, so the rest is sent again without it.
    api.refuseWhen((call) => call.body.sku === "KUR-014", new ApiError(refusal, 409, [{ path: "sku", message: refusal }]));
    renderForm();
    await fillValidProduct();
    fireEvent.click(chip("Price & stock"));
    fireEvent.click(screen.getByRole("button", { name: "More options" }));
    fireEvent.change(screen.getByLabelText("SKU (your own code)"), { target: { value: "KUR-014" } });
    fireEvent.click(chip("Review"));
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));

    await waitFor(() => expect(stepTitle()).toBe("Price & stock"));
    expect(screen.getByLabelText("SKU (your own code)")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(refusal)).toBeInTheDocument();
    // The refused field waits alone: the other fields went again at once, without the SKU (spec A14, R15), and no sale happened.
    const saves = [...api.of("create"), ...api.of("save")];
    const refused = saves.findIndex((call) => call.body.sku === "KUR-014");
    expect(refused).toBeGreaterThanOrEqual(0);
    expect(saves.slice(refused + 1).some((call) => call.body.price === 2499 && call.body.weight === 0.6 && !("sku" in call.body))).toBe(true);
    expect(api.of("putOnSale")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Not saved — 1 to fix · Show" })).toBeInTheDocument();
  });

  it("keeps a pickup location added mid-form when the seller taps Add another (ux Empty, Q16)", async () => {
    api.calls.length = 0;
    renderForm([]);
    fireEvent.click(chip("Price & stock"));
    expect(screen.getByText("Where is this kept? Add your shop address once.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add location/ }));
    fireEvent.click(await screen.findByRole("button", { name: "stub: save location" }));
    // Saving the location is the dialog's own submit; it must not move the outer form on.
    expect(stepTitle()).toBe("Price & stock");

    await fillValidProduct();
    // Stock is recorded when the seller has been at it, even if zero: an untouched zero is not a record (R4).
    fireEvent.change(screen.getByLabelText("Stock at Godown"), { target: { value: "0" } });
    fireEvent.input(screen.getByLabelText("Stock at Godown"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    expect(await screen.findByText("On sale now")).toBeInTheDocument();
    expect(api.merged().stockLocations).toEqual([{ orgAddressId: "loc-2", quantity: 0 }]);
    fireEvent.click(screen.getByRole("button", { name: "Add another" }));

    expect(stepTitle()).toBe("Photos and video");
    expect(screen.queryByRole("button", { name: /✓/ })).toBeNull();
    // The next product is a new draft, with the location still offered.
    api.calls.length = 0;
    await fillValidProduct();
    fireEvent.change(screen.getByLabelText("Stock at Godown"), { target: { value: "0" } });
    fireEvent.input(screen.getByLabelText("Stock at Godown"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    await waitFor(() => expect(api.of("putOnSale")).toHaveLength(1));
    expect(api.of("create")).toHaveLength(1);
    expect(api.merged().stockLocations).toEqual([{ orgAddressId: "loc-2", quantity: 0 }]);
  });
});
