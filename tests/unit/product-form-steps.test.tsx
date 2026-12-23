/**
 * A new product is five short steps (product-form U1): errors sit beside their field with a count
 * on the step, a save that cannot run says where, nothing in the form is disabled, and the gallery
 * editor keeps its video rules inside the first step.
 */
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PRODUCT_FORM_FIELDS } from "@/lib/validation/schemas/product.schema";
import { DEFAULT_SHOT_LIST } from "@server/catalog/shot-list";
import {
  FIELD_STEP,
  MORE_OPTIONS_FIELDS,
  PRODUCT_STEPS,
  errorCountsByStep,
  firstStepWithError,
  fieldsOfStep,
  stepLine,
  thingsToFix,
  type ProductStepKey,
} from "@/components/shared/forms/product/product-steps";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useParams: () => ({ orgId: "org-1" }),
  usePathname: () => "/org/org-1/products/new",
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const direct = vi.fn();
vi.mock("@/lib/image/upload-direct", () => ({ uploadDirect: (...args: unknown[]) => direct(...args) }));

import { draftApi } from "../helpers/draft-api";

const api = draftApi();
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<object>()), apiRequest: (url: string, init: never) => api.handler(url, init) }));

const { ProductForm } = await import("@/components/shared/forms/product");
const { ProductMediaManager } = await import("@/components/product/product-media-manager");

const endpoints = { presign: "/p", confirm: "/c" } as never;
const org = { id: "org-1", name: "Noor Attar House", code: "NOOR", handle: "noor" };

function renderCreate(onSubmit = vi.fn()) {
  render(
    <ProductForm
      categories={[{ id: "cat-1", name: "Abaya" }]}
      orgs={[org]}
      locations={[{ id: "loc-1", name: "Shop", city: "Mumbai", pincode: "400003", isActive: true }]}
      onSubmit={onSubmit}
      onCancel={vi.fn()}
      uploadEndpoints={endpoints}
    />,
  );
  return onSubmit;
}

const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));
const stepHeading = () => screen.getByTestId("step-title").textContent;

describe("the step map (spec R1, R2)", () => {
  it("puts every schema field in a step, so no error can sit where the shop cannot go", () => {
    for (const field of PRODUCT_FORM_FIELDS) expect(FIELD_STEP[field], field).toBeDefined();
  });

  it("keeps the six steps in the decided order", () => {
    expect(PRODUCT_STEPS.map((step) => step.label)).toEqual([
      "Photos and video", "What it is", "Price & stock", "Details", "More options", "Review",
    ]);
  });

  it("gathers every optional field in the one More options step, and in no other", () => {
    expect([...MORE_OPTIONS_FIELDS].sort()).toEqual(["barcode", "brandId", "familyId", "flags", "lowStockThreshold", "sku", "tags"]);
    for (const field of MORE_OPTIONS_FIELDS) expect(FIELD_STEP[field], field).toBe("more");
    const elsewhere = PRODUCT_FORM_FIELDS.filter((field) => FIELD_STEP[field] === "more");
    expect([...elsewhere].sort()).toEqual([...MORE_OPTIONS_FIELDS].sort());
  });

  it("counts nested errors on their step and finds the first one in step order (spec R4)", () => {
    const errors = {
      price: { type: "x", message: "Add the MRP printed on the pack" },
      stockLocations: { 0: { quantity: { type: "x", message: "Stock cannot be negative" } } },
      name: { type: "x", message: "Name needs 2 or more letters" },
    } as never;
    expect(errorCountsByStep(errors)).toMatchObject({ photos: 0, what: 1, price: 2 });
    expect(firstStepWithError(errors)).toBe("what");
    // With only the price missing, the save lands on Price & stock (spec A2).
    expect(firstStepWithError({ price: { type: "x", message: "Add the MRP printed on the pack" } } as never)).toBe("price");
    expect(thingsToFix(1)).toBe("1 thing to fix");
    expect(thingsToFix(2)).toBe("2 things to fix");
  });
});

describe("what is left, said where the shop is (smooth-listing)", () => {
  const footer = () => document.querySelector('[data-slot="action-bar"] [aria-live="polite"]')?.textContent;

  it("names the one thing left on the step on screen, then clears it", () => {
    renderCreate();
    expect(footer()).toBe("At least one photo is required");
    fireEvent.click(screen.getByRole("tab", { name: /^More options/ }));
    expect(footer()).toBe("Optional");
  });

  it("counts several things on a step and says so", () => {
    renderCreate();
    fireEvent.click(screen.getByRole("tab", { name: /^Price & stock/ }));
    expect(footer()).toMatch(/things left here$/);
  });

  it("does not paint a step red until the shop has left it", () => {
    renderCreate();
    fireEvent.click(screen.getByRole("tab", { name: /^Price & stock/ }));
    expect(screen.getByLabelText(/^MRP \(₹\)/)).not.toHaveAttribute("aria-invalid", "true");
  });

  it("paints the step's own fields red once it is left, and a typed fix clears it", async () => {
    renderCreate();
    fireEvent.click(screen.getByRole("tab", { name: /^Price & stock/ }));
    fireEvent.click(screen.getByRole("tab", { name: /^What it is/ }));
    fireEvent.click(screen.getByRole("tab", { name: /^Price & stock/ }));
    const mrp = screen.getByLabelText(/^MRP \(₹\)/);
    await waitFor(() => expect(mrp).toHaveAttribute("aria-invalid", "true"));
    fireEvent.change(mrp, { target: { value: "499" } });
    await waitFor(() => expect(mrp).not.toHaveAttribute("aria-invalid", "true"));
  });

  it("never blocks Next, whatever is missing", () => {
    renderCreate();
    next();
    expect(stepHeading()).toBe("What it is");
  });
});

describe("stepLine and fieldsOfStep (smooth-listing)", () => {
  const problem = (step: ProductStepKey, message: string) => ({ path: message, message, step });

  it("says the single problem in its own words, a count for several, and looks good for none", () => {
    expect(stepLine("what", [problem("what", "Pick a category")], ["what", "review"])).toBe("1 thing left here");
    expect(stepLine("photos", [{ path: "media", message: "At least one photo is required", step: "photos" }], ["photos", "review"])).toBe("At least one photo is required");
    expect(stepLine("what", [problem("what", "a"), problem("what", "b")], ["what", "review"])).toBe("2 things left here");
    expect(stepLine("what", [problem("price", "x")], ["what", "review"])).toBe("Looks good");
  });

  it("More options is always optional, and Review counts only the steps that are shown", () => {
    expect(stepLine("more", [problem("more", "x")], ["more"])).toBe("Optional");
    const all = [problem("what", "a"), problem("details", "hidden step")];
    expect(stepLine("review", all, ["what", "review"])).toBe("1 thing to fix");
    expect(stepLine("review", [], ["what", "review"])).toBe("All set");
  });

  it("fieldsOfStep returns exactly the fields the step map gives that step", () => {
    expect(fieldsOfStep("price")).toEqual(expect.arrayContaining(["price", "salePrice", "weight", "stockLocations"]));
    for (const field of fieldsOfStep("what")) expect(FIELD_STEP[field]).toBe("what");
  });
});

describe("section marks (smooth-listing)", () => {
  it("never ticks a section just for being left, and marks one with something missing", () => {
    renderCreate();
    next();
    expect(screen.getByRole("tab", { name: /^Photos and video/ })).toHaveTextContent("Photos and video");
    expect(screen.queryByLabelText("Section complete")).toBeNull();
    expect(screen.getByLabelText("Something still to fill in")).toBeInTheDocument();
  });

  it("keeps the step bar and the tabs in the same place on every step", () => {
    renderCreate();
    for (let i = 0; i < 4; i += 1) {
      expect(screen.getByRole("tablist")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
      next();
    }
  });
});

describe("Price & stock (smooth-listing unit 6)", () => {
  const openPrice = () => {
    next();
    next();
    expect(stepHeading()).toBe("Price & stock");
  };

  it("puts MRP and Sale price in one row, with no separate MRP box", () => {
    renderCreate();
    openPrice();
    const mrp = screen.getByLabelText(/^MRP \(₹\)/);
    const sale = screen.getByLabelText(/^Sale price \(₹\)/);
    expect(mrp.closest(".grid")).toBe(sale.closest(".grid"));
    expect(mrp.closest(".grid")).toHaveClass("grid-cols-2");
    expect(screen.getAllByLabelText(/MRP/)).toHaveLength(1);
    expect(screen.getByText("The printed price. Same on every channel.")).toBeInTheDocument();
    expect(screen.getByText("Leave empty if not on sale.")).toBeInTheDocument();
  });

  it("asks for the weight after packaging, not the packed weight", () => {
    renderCreate();
    openPrice();
    expect(screen.getByLabelText(/^Weight after packaging \(kg\)/)).toBeInTheDocument();
    expect(screen.getByText("In kg. Example: 0.6 = 600 g")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Packed weight/)).toBeNull();
  });

  it("does not ask which shop it is for when there is only one", () => {
    renderCreate();
    openPrice();
    expect(screen.queryByLabelText(/Organisation/)).toBeNull();
    expect(screen.queryByText("Selling from")).toBeNull();
  });

  it("keeps stock per pickup location, with a stock box on each row and Add another", () => {
    renderCreate();
    openPrice();
    expect(screen.getByText("Shop")).toBeInTheDocument();
    expect(screen.getByLabelText("Stock at Shop")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add your first warehouse/ })).toBeNull();
  });

  it("shows the dashed empty state with 'Add your first warehouse' before any exists", () => {
    render(
      <ProductForm
        categories={[{ id: "cat-1", name: "Abaya" }]}
        orgs={[org]}
        locations={[]}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        uploadEndpoints={endpoints}
      />,
    );
    openPrice();
    expect(screen.getByText("You haven't added a warehouse yet. Stock is kept per pickup location.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add your first warehouse/ })).toBeInTheDocument();
    expect(screen.queryByText(/^Total:/)).toBeNull();
  });
});

describe("stepped create", () => {
  it("opens on Photos and video with the first tab selected, and Next moves without validating (spec R1)", () => {
    renderCreate();
    expect(stepHeading()).toBe("Photos and video");
    expect(screen.getByRole("tab", { name: /^Photos and video/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("First photo is the cover. Tap 'Make cover' on another to change it.")).toBeInTheDocument();
    next();
    expect(stepHeading()).toBe("What it is");
    expect(screen.getByRole("tab", { name: /^What it is/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("holds every optional field on the More options tab and none on the other steps (spec R2)", () => {
    renderCreate();
    const inStep = (title: string, label: string | RegExp) => screen.getByLabelText(label).closest("section")!.hasAttribute("hidden") === false && stepHeading() === title;
    const optional = ["SKU (your own code)", "Tell me when stock is below", /^Barcode/, /^Tags/];
    for (const step of ["What it is", "Price & stock"]) {
      fireEvent.click(screen.getByRole("tab", { name: new RegExp(`^${step.replace("&", "\\&")}`) }));
      for (const label of optional) expect(screen.getByLabelText(label).closest("section")).toHaveAttribute("hidden");
    }
    fireEvent.click(screen.getByRole("tab", { name: /^More options/ }));
    expect(stepHeading()).toBe("More options");
    for (const label of optional) expect(inStep("More options", label)).toBe(true);
    expect(screen.queryByRole("button", { name: "More options" })).toBeNull();
  });

  it("shows no pending or done mark on More options, but opens it for a refused field", () => {
    renderCreate();
    next();
    fireEvent.click(screen.getByRole("tab", { name: /^More options/ }));
    fireEvent.click(screen.getByRole("tab", { name: /^Review/ }));
    expect(screen.getByRole("tab", { name: /^More options/ })).toHaveTextContent(/^More options$/);
  });

  it("puts the brand and origin block on More options, not Details", () => {
    renderCreate();
    const block = screen.getByText("Who makes it and where it's from");
    expect(block.closest("section")).toHaveAttribute("hidden");
    fireEvent.click(screen.getByRole("tab", { name: /^More options/ }));
    expect(block.closest("section")).not.toHaveAttribute("hidden");
  });

  it("Put on sale on an empty form lists everything missing in the Almost there sheet and asks no draft of the server (spec A3, R5)", async () => {
    const onSubmit = renderCreate();
    fireEvent.click(screen.getByRole("tab", { name: /^Review/ }));
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));

    // Nothing was typed, so every item of the minimum is missing, the first being the photo (ux.md S3, Many items).
    expect(await screen.findByText("Almost there")).toBeInTheDocument();
    expect(screen.getByText("Buyers need 7 more things before this can go on sale on Bhendi-Bazaar.Com.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go to Photo" })).toBeInTheDocument();
    expect(screen.getByText("Your draft is saved. Nothing you typed is lost.")).toBeInTheDocument();
    // The form behind opened the step holding the first missing item (Q18), and nothing was sent.
    expect(stepHeading()).toBe("Photos and video");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.body.querySelectorAll("[disabled]")).toHaveLength(0);
    // No banner at the top or bottom of the form (spec R4).
    expect(screen.queryByText("Please fix the highlighted fields and try again.")).toBeNull();
  });

  it("Review lists every problem as a line that opens its step (spec R3)", async () => {
    renderCreate();
    fireEvent.click(screen.getByRole("tab", { name: /^Review/ }));
    expect(screen.getByText("This is how buyers will see it.")).toBeInTheDocument();
    const line = await screen.findByRole("button", { name: /Add the MRP printed on the pack/ });
    fireEvent.click(line);
    expect(stepHeading()).toBe("Price & stock");
  });

  it("disables nothing on any step (spec A8, R13)", async () => {
    renderCreate();
    // No category is chosen, so Details is not a step: five of the six.
    const shown = PRODUCT_STEPS.length - 1;
    for (let step = 0; step < shown; step += 1) {
      expect(document.body.querySelectorAll("[disabled]"), stepHeading() ?? "").toHaveLength(0);
      if (step < shown - 1) next();
    }
    fireEvent.click(screen.getByRole("button", { name: "Put on sale" }));
    await waitFor(() => expect(stepHeading()).toBe("Photos and video"));
    expect(document.body.querySelectorAll("[disabled]")).toHaveLength(0);
  });
});

describe("Photos and video keeps the gallery editor's rules (spec R14–R16)", () => {
  const item = (n: number, kind: "IMAGE" | "VIDEO" = "IMAGE") => ({
    kind, ref: `https://cdn.example.com/${n}.${kind === "VIDEO" ? "mp4" : "jpg"}`, isThumbnail: n === 0 && kind === "IMAGE", slot: null,
  });

  function renderManager(value: ReturnType<typeof item>[], savedMedia: never[] = []) {
    const onChange = vi.fn();
    render(
      <ProductMediaManager value={value} onChange={onChange} endpoints={endpoints} shotList={[]} orgCode="NOOR" savedMedia={savedMedia} />,
    );
    return onChange;
  }

  it("offers Take a photo, Choose from device and From media library on the Add more tile", async () => {
    render(
      <ProductMediaManager value={[]} onChange={vi.fn()} endpoints={endpoints} shotList={[]} orgCode="NOOR" orgId="org-1" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add more" }));
    expect(await screen.findByRole("button", { name: "Take a photo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose from device" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "From media library" })).toBeInTheDocument();
  });

  it("starts with the category's first three slots as tiles, then Add more", () => {
    render(
      <ProductMediaManager value={[]} onChange={vi.fn()} endpoints={endpoints} shotList={DEFAULT_SHOT_LIST} orgCode="NOOR" />,
    );
    const tiles = screen.getAllByRole("listitem");
    expect(tiles.map((tile) => within(tile).getByRole("button").textContent)).toEqual([
      expect.stringContaining("Front"), expect.stringContaining("Back"), expect.stringContaining("Detail"), expect.stringContaining("Add more"),
    ]);
    // The label and scale slots stay reachable through "Move to a slot", not as starter tiles.
    expect(screen.queryByRole("button", { name: /Add label/ })).toBeNull();
  });

  it("opens the same menu on a slot tile, and the library row is absent without a shop", async () => {
    render(
      <ProductMediaManager value={[]} onChange={vi.fn()} endpoints={endpoints} shotList={DEFAULT_SHOT_LIST} orgCode="NOOR" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add front" }));
    expect(await screen.findByRole("button", { name: "Take a photo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose from device" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "From media library" })).toBeNull();
  });

  it("badges the first photo as the cover, and Make cover moves it", () => {
    function Harness() {
      const [media, setMedia] = useState([item(0), { ...item(1), isThumbnail: false }]);
      return <ProductMediaManager value={media} onChange={setMedia as never} endpoints={endpoints} shotList={[]} orgCode="NOOR" />;
    }
    render(<Harness />);
    const [first, second] = screen.getAllByRole("group");
    expect(within(first).getByText("Cover")).toBeInTheDocument();
    expect(within(first).queryByRole("button", { name: "Make cover" })).toBeNull();
    fireEvent.click(within(second).getByRole("button", { name: "Make cover" }));
    const [afterFirst, afterSecond] = screen.getAllByRole("group");
    expect(within(afterSecond).getByText("Cover")).toBeInTheDocument();
    expect(within(afterFirst).getByRole("button", { name: "Make cover" })).toBeInTheDocument();
  });

  it("makes the first photo the cover on its own when none is chosen, and again after the cover is removed", async () => {
    function Harness() {
      const [media, setMedia] = useState([{ ...item(0), isThumbnail: false }, { ...item(1), isThumbnail: false }]);
      return (
        <>
          <ProductMediaManager value={media} onChange={setMedia as never} endpoints={endpoints} shotList={[]} orgCode="NOOR" />
          <output data-testid="covers">{media.filter((row) => row.isThumbnail).map((row) => row.ref).join(" ")}</output>
        </>
      );
    }
    render(<Harness />);
    // Nothing commits until the gallery changes, so a change is what settles the cover.
    fireEvent.click(within(screen.getAllByRole("group")[1]).getByRole("button", { name: "More for extra photo 2" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Description for extra photo 2" }), { target: { value: "side" } });
    expect(screen.getByTestId("covers").textContent).toBe(item(0).ref);
    fireEvent.click(within(screen.getAllByRole("group")[0]).getByRole("button", { name: "More for extra photo 1" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove extra photo 1" }));
    expect(screen.getByTestId("covers").textContent).toBe(item(1).ref);
  });

  it("turns the empty tiles red and says a photo is needed once the section was left", () => {
    const { rerender } = render(
      <ProductMediaManager value={[]} onChange={vi.fn()} endpoints={endpoints} shotList={DEFAULT_SHOT_LIST} orgCode="NOOR" />,
    );
    expect(screen.queryByText("At least one photo is required")).toBeNull();
    const isRed = (name: string) => screen.getByRole("button", { name }).className.split(/\s+/).includes("border-destructive");
    expect(isRed("Add front")).toBe(false);
    rerender(
      <ProductMediaManager value={[]} onChange={vi.fn()} endpoints={endpoints} shotList={DEFAULT_SHOT_LIST} orgCode="NOOR" showRequired />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("At least one photo is required");
    expect(isRed("Add front")).toBe(true);
    expect(isRed("Add more")).toBe(false);
  });

  it("refuses an eleventh item by saying so, and Add more stays tappable (spec A10, Q36)", () => {
    renderManager(Array.from({ length: 10 }, (_, n) => item(n)));
    const add = screen.getByRole("button", { name: "Add more" });
    expect(add).not.toBeDisabled();
    fireEvent.click(add);
    expect(screen.getByRole("alert")).toHaveTextContent("A product can have at most 10 gallery items");
    expect(screen.queryByRole("button", { name: "Take a photo" })).toBeNull();
  });

  it("disables nothing at the cap: every add path says why instead (spec A8, R13)", () => {
    renderManager(Array.from({ length: 10 }, (_, n) => item(n)));
    expect(document.body.querySelectorAll("[disabled]")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "YouTube video" }));
    fireEvent.click(screen.getByRole("button", { name: /Add video/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("A product can have at most 10 gallery items");
  });

  it("disables nothing while a video uploads (spec A8)", async () => {
    let finish: (value: unknown) => void = () => {};
    direct.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    renderManager([item(0)]);
    const input = document.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "clip.mp4", { type: "video/mp4" })] } });
    expect(await screen.findByText("Uploading…")).toBeInTheDocument();
    expect(document.body.querySelectorAll("[disabled]")).toHaveLength(0);
    finish({ url: "https://cdn.example.com/clip.mp4", assetId: "a-1", reused: false });
  });

  it("never loses an item or passes 10 when two picks overlap (spec R14, Q36)", async () => {
    // A stateful parent, as the form is: each commit re-renders with the new gallery.
    function Harness({ start }: { start: ReturnType<typeof item>[] }) {
      const [media, setMedia] = useState(start);
      return (
        <>
          <ProductMediaManager value={media} onChange={setMedia as never} endpoints={endpoints} shotList={[]} orgCode="NOOR" />
          <output data-testid="refs">{media.map((row) => row.ref).join(" ")}</output>
        </>
      );
    }
    const resolvers: Array<(value: unknown) => void> = [];
    direct.mockImplementation(() => new Promise((resolve) => resolvers.push(resolve)));
    render(<Harness start={Array.from({ length: 8 }, (_, n) => item(n))} />);
    const input = document.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    const clip = (name: string) => new File(["x"], name, { type: "video/mp4" });

    fireEvent.change(input, { target: { files: [clip("a.mp4")] } });
    expect(await screen.findByText("1 video still uploading")).toBeInTheDocument();
    // A second tap on Add more mid-upload waits, by saying so, rather than racing the first.
    fireEvent.click(screen.getByRole("button", { name: /Uploading/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Wait for the upload to finish");
    // A pick that still reaches the input (a slot's own picker) must not overwrite the first.
    fireEvent.change(input, { target: { files: [clip("b.mp4"), clip("c.mp4")] } });

    // Land every upload, one at a time, waiting for each to be committed before the next.
    const land = async (name: string) => {
      await waitFor(() => expect(resolvers.length).toBeGreaterThan(0));
      resolvers.shift()?.({ url: `https://cdn.example.com/${name}`, assetId: name, reused: false });
    };
    await land("a.mp4");
    await waitFor(() => expect(screen.getByTestId("refs").textContent).toContain("a.mp4"));
    // The second batch commits once both its files land; only b still fits beside the 8 and a.
    await land("b.mp4");
    await land("c.mp4");
    await waitFor(() => expect(screen.getByTestId("refs").textContent).toContain("b.mp4"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("A product can have at most 10 gallery items"));

    const refs = screen.getByTestId("refs").textContent?.split(" ") ?? [];
    expect(refs).toContain("https://cdn.example.com/a.mp4");
    expect(refs).toContain("https://cdn.example.com/b.mp4");
    expect(refs).toHaveLength(10);
    for (let n = 0; n < 8; n += 1) expect(refs).toContain(item(n).ref);
    direct.mockReset();
  });

  it("gives a video row no Cover button (spec A10, R15)", () => {
    renderManager([item(0), item(1, "VIDEO")]);
    const tiles = screen.getAllByRole("group");
    const videoTile = tiles.find((tile) => within(tile).queryByText("Video"));
    expect(videoTile).toBeDefined();
    expect(within(videoTile as HTMLElement).queryByRole("button", { name: /cover/i })).toBeNull();
    expect(within(videoTile as HTMLElement).queryByText("Cover")).toBeNull();
  });

  it("marks a fresh video Processing with the code's copy (spec A9, R16)", () => {
    renderManager([item(0), item(1, "VIDEO")]);
    expect(screen.getByText("Processing")).toBeInTheDocument();
    expect(
      screen.getByText("Being made playable in the background. Save whenever you like; it plays on the product page once ready."),
    ).toBeInTheDocument();
  });

  it("refuses a 250 MB video before a byte moves (spec A9)", async () => {
    renderManager([item(0)]);
    const input = document.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    const clip = new File(["x"], "clip.mov", { type: "video/quicktime" });
    Object.defineProperty(clip, "size", { value: 250 * 1024 * 1024 });
    fireEvent.change(input, { target: { files: [clip] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not upload clip.mov (Too large: clip.mov. A video is at most 200 MB).",
    );
    expect(direct).not.toHaveBeenCalled();
  });

  it("lets Next leave the step while a video is processing (spec A9)", async () => {
    direct.mockResolvedValueOnce({ url: "https://cdn.example.com/clip.mp4", assetId: "a-1", reused: false });
    renderCreate();
    const input = document.querySelector('input[type="file"][multiple]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "clip.mp4", { type: "video/mp4" })] } });
    expect(await screen.findByText("Processing")).toBeInTheDocument();
    next();
    expect(stepHeading()).toBe("What it is");
  });
});
