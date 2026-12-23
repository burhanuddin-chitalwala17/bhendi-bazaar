/**
 * Changing the category names what will not carry over (product-form U3; spec R6, A4; D5, Q9): the
 * sheet lists the answers the new type does not ask, "Keep {old}" changes nothing, and answers stay
 * in the form until save, so switching back restores them while the save sends only what is asked.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FACT, MEASURE } from "@server/listing/listing-facts";
import type { ProductTypeRecord } from "@server/listing/product-type.types";
import { CATEGORY_SHEET, answersLost, keepAsked } from "@/components/shared/forms/product/category-change";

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
const readiness = vi.fn(async () => []);
vi.mock("@/components/product/listingApiClient", async (importActual) => ({
  ...(await importActual<typeof import("@/components/product/listingApiClient")>()),
  listingApiClient: { readiness: (...args: unknown[]) => readiness(...(args as [])), listValues: async () => ({}), createFamily: vi.fn() },
}));

import { draftApi } from "../helpers/draft-api";

const api = draftApi();
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<object>()), apiRequest: (url: string, init: never) => api.handler(url, init) }));

const { ProductForm } = await import("@/components/shared/forms/product");

const abaya: ProductTypeRecord = {
  key: "islamic-wear",
  label: "Islamic wear",
  facts: [FACT.COLOUR, FACT.MATERIAL, FACT.SLEEVE_LENGTH],
  measures: [{ key: MEASURE.LENGTH, label: "Length", unit: "in", required: true }],
  variantAxis: [],
  kinds: [{ key: "rida", label: "Rida" }],
  factLabels: { [FACT.MATERIAL]: "Fabric" },
  labelFrom: [],
  labelScale: null,
};
const ring: ProductTypeRecord = {
  key: "jewellery",
  label: "Jewellery",
  facts: [FACT.COLOUR, FACT.PLATING, FACT.PACK_QUANTITY],
  measures: [{ key: MEASURE.DIAMETER, label: "Inner diameter", unit: "mm", required: true }],
  variantAxis: [],
  kinds: [{ key: "ring", label: "Ring" }],
  factLabels: {},
  labelFrom: [],
  labelScale: null,
};
const option = (key: string) => ({ key, label: key[0].toUpperCase() + key.slice(1), orgId: null });
const listingValues = {
  colour: [option("black")],
  material: [option("crepe")],
  sleeveLength: [option("full")],
  plating: [option("gold")],
};

const org = { id: "org-1", name: "Noor Attar House", code: "NOOR", handle: "noor" };
beforeEach(() => {
  api.calls.length = 0;
});

const stepTitle = () => screen.getByTestId("step-title").textContent;
const chip = (label: string) => screen.getByRole("tab", { name: new RegExp(`^${label.replace("&", "\\&")}`) });

function renderForm() {
  render(
    <ProductForm
      categories={[
        { id: "cat-abaya", name: "Abaya", productType: "islamic-wear" },
        { id: "cat-ring", name: "Ring", productType: "jewellery" },
        { id: "cat-gift", name: "Gift card" },
      ]}
      productTypes={[abaya, ring]}
      listingValues={listingValues}
      orgs={[org]}
      locations={[{ id: "loc-1", name: "Shop", city: "Mumbai", pincode: "400003", isActive: true }]}
      onSubmit={vi.fn() as never}
      onCancel={vi.fn()}
      uploadEndpoints={{ presign: "/p", confirm: "/c" } as never}
      sellsElsewhere
    />,
  );
  return api;
}

async function pick(name: string) {
  fireEvent.click(chip("What it is"));
  fireEvent.click(screen.getByRole("button", { name: /^Category/ }));
  fireEvent.click((await screen.findAllByRole("button", { name: name }))[0]);
}

async function fillAbayaDetails() {
  await pick("Abaya");
  fireEvent.click(chip("Details"));
  fireEvent.change(screen.getByLabelText("Colour"), { target: { value: "black" } });
  fireEvent.change(screen.getByLabelText("Fabric"), { target: { value: "crepe" } });
  fireEvent.change(screen.getByLabelText("Sleeve length"), { target: { value: "full" } });
  fireEvent.change(screen.getByLabelText(/^Length \(in\)/), { target: { value: "54" } });
}

/** Everything else a save needs, ending on Review. */
async function fillTheRest(name: string) {
  fireEvent.click(chip("Photos and video"));
  fireEvent.click(screen.getByRole("button", { name: "stub: add a cover photo" }));
  fireEvent.click(chip("What it is"));
  fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Plain and well made." } });
  fireEvent.click(chip("Price & stock"));
  fireEvent.change(screen.getByLabelText(/^MRP \(₹\)/), { target: { value: "999" } });
  fireEvent.change(screen.getByLabelText(/^Weight after packaging/), { target: { value: "0.1" } });
  fireEvent.click(chip("Review"));
  expect(stepTitle()).toBe("Review");
}

const sheetTitle = () => screen.queryByText("Change to Ring?");

describe("what a category change loses (D5)", () => {
  it("lists answered facts and measurements the new type does not ask, in the old type's words (spec A4)", () => {
    const values = { facts: { colour: "black", material: "crepe", sleeveLength: "full" }, measurements: { length: 54 }, kind: null };
    expect(answersLost(values, abaya, ring)).toEqual(["Fabric", "Sleeve length", "Length"]);
    // A blank answer is nothing to lose; a shared fact carries over.
    expect(answersLost({ facts: { colour: "black", material: "" } }, abaya, ring)).toEqual([]);
    expect(answersLost(values, abaya, abaya)).toEqual([]);
    expect(answersLost(values, null, ring)).toEqual([]);
  });

  it("names a kind the new type cannot hold, even for a category with no type", () => {
    expect(answersLost({ kind: "rida" }, abaya, ring)).toEqual(["Kind"]);
  });

  it("a category with no type asks nothing, so every answer is named and none is saved (D5)", () => {
    const values = { facts: { colour: "black", material: "crepe" }, measurements: { length: 54 }, kind: "rida" };
    expect(answersLost(values, abaya, null)).toEqual(["Colour", "Fabric", "Length", "Kind"]);
    expect(keepAsked(values, null)).toEqual({ facts: {}, measurements: {}, kind: null });
  });

  it("the save keeps only what the chosen type asks", () => {
    const values = { facts: { colour: "black", material: "crepe" }, measurements: { length: 54, diameter: 17 }, kind: "rida" };
    expect(keepAsked(values, ring)).toEqual({ facts: { colour: "black" }, measurements: { diameter: 17 }, kind: null });
    expect(keepAsked(values, abaya)).toEqual({ facts: { colour: "black", material: "crepe" }, measurements: { length: 54 }, kind: "rida" });
  });

  it("keeps a product's own country, maker, packer and importer whatever the type, since no type asks them (A4 review)", () => {
    const values = { facts: { colour: "black", manufacturer: "Gulf Works", countryOfOrigin: "AE" }, measurements: {}, kind: null };
    expect(keepAsked(values, null).facts).toEqual({ manufacturer: "Gulf Works", countryOfOrigin: "AE" });
    expect(keepAsked(values, ring).facts).toEqual({ colour: "black", manufacturer: "Gulf Works", countryOfOrigin: "AE" });
  });

  it("words the sheet exactly as ux.md's copy deck", () => {
    expect(CATEGORY_SHEET.title("Ring")).toBe("Change to Ring?");
    expect(CATEGORY_SHEET.body(["Fabric", "Length", "Sleeve"], "Ring")).toBe("Fabric, Length, Sleeve won't apply to a ring.");
    expect(CATEGORY_SHEET.body(["Fabric"], "Abaya")).toBe("Fabric won't apply to an abaya.");
    expect(CATEGORY_SHEET.keep("Abaya")).toBe("Keep Abaya");
    expect(CATEGORY_SHEET.change("Ring")).toBe("Change to Ring");
  });
});

describe("the category-change sheet (spec R6)", () => {
  it("switching Abaya to Ring lists the three answers that won't carry over (spec A4)", async () => {
    renderForm();
    await fillAbayaDetails();
    await pick("Ring");
    expect(await screen.findByText("Change to Ring?")).toBeInTheDocument();
    expect(screen.getByText("Fabric, Sleeve length, Length won't apply to a ring.")).toBeInTheDocument();
    expect(document.body.querySelectorAll("[disabled]")).toHaveLength(0);
  });

  it("'Keep Abaya' changes nothing (spec A4)", async () => {
    renderForm();
    await fillAbayaDetails();
    await pick("Ring");
    fireEvent.click(await screen.findByRole("button", { name: "Keep Abaya" }));
    await waitFor(() => expect(sheetTitle()).toBeNull());
    expect(screen.getByRole("button", { name: /^Category/ })).toHaveTextContent("Abaya");
    fireEvent.click(chip("Details"));
    expect(screen.getByLabelText("Fabric")).toHaveValue("crepe");
    expect(screen.getByLabelText(/^Length \(in\)/)).toHaveValue(54);
  });

  it("switching back after confirming restores the answers (spec A4)", async () => {
    renderForm();
    await fillAbayaDetails();
    await pick("Ring");
    fireEvent.click(await screen.findByRole("button", { name: "Change to Ring" }));
    await waitFor(() => expect(sheetTitle()).toBeNull());
    fireEvent.click(chip("Details"));
    expect(screen.queryByLabelText("Fabric")).toBeNull();
    expect(screen.getByLabelText("Colour")).toHaveValue("black");

    // Ring has nothing Abaya would lose, so the way back asks nothing.
    await pick("Abaya");
    expect(screen.queryByText("Change to Abaya?")).toBeNull();
    fireEvent.click(chip("Details"));
    expect(screen.getByLabelText("Fabric")).toHaveValue("crepe");
    expect(screen.getByLabelText("Sleeve length")).toHaveValue("full");
    expect(screen.getByLabelText(/^Length \(in\)/)).toHaveValue(54);
  });

  it("a kind kept from Abaya shows again when switched back", async () => {
    renderForm();
    await pick("Abaya");
    fireEvent.click(chip("Details"));
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "rida" } });
    await pick("Ring");
    expect(await screen.findByText("Kind won't apply to a ring.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change to Ring" }));
    await waitFor(() => expect(sheetTitle()).toBeNull());
    await pick("Abaya");
    fireEvent.click(chip("Details"));
    expect(screen.getByLabelText("Kind")).toHaveValue("rida");
  });

  it("asks nothing when no answer would be lost", async () => {
    renderForm();
    await pick("Abaya");
    await pick("Ring");
    expect(sheetTitle()).toBeNull();
    expect(screen.getByRole("button", { name: /^Category/ })).toHaveTextContent("Ring");
  });

  it("saves only the answers the chosen category asks (Q9)", async () => {
    const onSubmit = renderForm();
    await fillAbayaDetails();
    await pick("Ring");
    fireEvent.click(await screen.findByRole("button", { name: "Change to Ring" }));
    fireEvent.click(chip("Details"));
    fireEvent.change(screen.getByLabelText(/^Inner diameter \(mm\)/), { target: { value: "17" } });
    fireEvent.click(chip("Photos and video"));
    fireEvent.click(screen.getByRole("button", { name: "stub: add a cover photo" }));
    fireEvent.click(chip("What it is"));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Silver Ring" } });
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "A plain silver ring." } });
    fireEvent.click(chip("Price & stock"));
    fireEvent.change(screen.getByLabelText(/^MRP \(₹\)/), { target: { value: "999" } });
    fireEvent.change(screen.getByLabelText(/^Weight after packaging/), { target: { value: "0.1" } });
    fireEvent.click(chip("Review"));
    expect(stepTitle()).toBe("Review");
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));

    await waitFor(() => expect(onSubmit.of("putOnSale")).toHaveLength(1));
    const sent = onSubmit.merged() as { categoryId: string; facts: object; measurements: object };
    expect(sent.categoryId).toBe("cat-ring");
    expect(sent.facts).toMatchObject({ colour: "black" });
    expect(Object.keys(sent.facts).sort()).toEqual(["colour", "packQuantity", "plating"]);
    // Abaya's Fabric, Sleeve length and Length stayed in the form but are not sent.
    expect(sent.measurements).toEqual({ diameter: 17 });
  });

  it("switching to a category with no type names every answer, and the save sends none of them (D5)", async () => {
    const onSubmit = renderForm();
    await fillAbayaDetails();
    await pick("Gift card");
    expect(await screen.findByText("Colour, Fabric, Sleeve length, Length won't apply to a gift card.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change to Gift card" }));
    await fillTheRest("Gift voucher");
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));

    await waitFor(() => expect(onSubmit.of("putOnSale")).toHaveLength(1));
    const sent = onSubmit.merged() as { facts: object; measurements: object };
    expect(sent.facts).toEqual({});
    expect(sent.measurements).toEqual({});
  });

  it("asks readiness with no kind left over from another type", async () => {
    renderForm();
    await pick("Abaya");
    fireEvent.click(chip("Details"));
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "rida" } });
    await pick("Ring");
    fireEvent.click(await screen.findByRole("button", { name: "Change to Ring" }));
    await waitFor(() =>
      expect(readiness).toHaveBeenLastCalledWith("/api/org/org-1", expect.objectContaining({ categoryId: "cat-ring", kind: null }), expect.anything()),
    );
  });
});

describe("a blank number box is not an answer", () => {
  it("a blank measurement saves", async () => {
    const onSubmit = renderForm();
    await fillAbayaDetails();
    fireEvent.change(screen.getByLabelText(/^Length \(in\)/), { target: { value: "" } });
    await fillTheRest("Crepe Abaya");
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    await waitFor(() => expect(onSubmit.of("putOnSale")).toHaveLength(1));
    const sent = onSubmit.merged() as { measurements: Record<string, unknown> };
    expect(sent.measurements.length ?? null).toBeNull();
  });

  it("a blank Length left behind by Abaya → Ring never blocks the save", async () => {
    const onSubmit = renderForm();
    await fillAbayaDetails();
    fireEvent.change(screen.getByLabelText(/^Length \(in\)/), { target: { value: "" } });
    await pick("Ring");
    fireEvent.click(await screen.findByRole("button", { name: "Change to Ring" }));
    await fillTheRest("Silver Ring");
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    await waitFor(() => expect(onSubmit.of("putOnSale")).toHaveLength(1));
  });

  it("a cleared number fact saves", async () => {
    const onSubmit = renderForm();
    await pick("Ring");
    fireEvent.click(chip("Details"));
    fireEvent.change(screen.getByLabelText("Pack of"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Pack of"), { target: { value: "" } });
    await fillTheRest("Silver Ring");
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    await waitFor(() => expect(onSubmit.of("putOnSale")).toHaveLength(1));
  });
});

describe("Details only exists for a category with a product type (smooth-listing)", () => {
  const hasTab = (name: RegExp) => screen.queryByRole("tab", { name }) !== null;

  it("is not a tab until a typed category is chosen, and goes again for an untyped one", async () => {
    renderForm();
    expect(hasTab(/^Details/)).toBe(false);
    await pick("Abaya");
    expect(hasTab(/^Details/)).toBe(true);
    await pick("Gift card");
    expect(hasTab(/^Details/)).toBe(false);
    expect(screen.queryByText(/has no product type/)).toBeNull();
  });

  it("Next and Back skip it while hidden, and go through it when shown", async () => {
    renderForm();
    fireEvent.click(chip("Price & stock"));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(stepTitle()).toBe("More options");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(stepTitle()).toBe("Price & stock");
    await pick("Abaya");
    fireEvent.click(chip("Price & stock"));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(stepTitle()).toBe("Details");
  });

  it("opens on the Required chip, and Next is never held up by an unanswered one", async () => {
    renderForm();
    await pick("Abaya");
    fireEvent.click(chip("Details"));
    expect(screen.getByRole("button", { name: /^Required/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(stepTitle()).toBe("More options");
  });

  it("keeps the brand and origin block off Details", async () => {
    renderForm();
    await pick("Abaya");
    fireEvent.click(chip("Details"));
    expect(screen.queryByText("Who makes it and where it's from")?.closest("section")).not.toBe(
      screen.getByTestId("step-title").closest("form")!.querySelector("section:not([hidden])"),
    );
  });
});
