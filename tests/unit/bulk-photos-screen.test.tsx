/**
 * bulk-photo-drop U5 on screen: B1 pick and upload, B2 sorting, B3 check the groups. The batch's routes, the store upload and the
 * canvas are stubbed; the server's own rules are pinned in tests/integration/listing-batch*.test.ts. Names carry the A id.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBatchStore, memoryBatchBackend } from "@/lib/offline/batch-store";
import type { ListingBatchDTO, BatchPhotoDTO, BatchGroupDTO } from "@server/listing/bulk/batch.types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/org/org-1/products/photos" }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/image/shrink", async (original) => ({
  ...(await original<object>()),
  shrinkPhoto: async (file: File) => new File([new Uint8Array(500_000)], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }),
}));
vi.mock("@/lib/image/downscale", () => ({ downscaleImage: async (file: File) => file }));
vi.mock("@/lib/image/hash", () => ({ sha256HexOf: async (file: Blob) => `hash-${(file as File).name}` }));
const direct = vi.fn();
vi.mock("@/lib/image/upload-direct", () => ({ uploadDirect: (...args: unknown[]) => direct(...args) }));
let online = true;
vi.mock("@/hooks/core/useOnline", () => ({ useOnline: () => online }));

const api = {
  start: vi.fn(), current: vi.fn(), registerPhotos: vi.fn(), reportPhoto: vi.fn(), sort: vi.fn(), sortMyself: vi.fn(),
  saveGroups: vi.fn(), make: vi.fn(), close: vi.fn(),
};
vi.mock("@/components/listing/bulk/batchApiClient", () => ({ batchApiClient: api }));
const usageRead = vi.fn();
vi.mock("@/components/listing/assistApiClient", () => ({ assistApiClient: { usage: (...args: unknown[]) => usageRead(...args) } }));

if (!URL.createObjectURL) URL.createObjectURL = () => "blob:x";
if (!URL.revokeObjectURL) URL.revokeObjectURL = () => undefined;

const { BatchScreen } = await import("@/components/listing/bulk/BatchScreen");
const { BatchUploadProvider } = await import("@/components/listing/bulk/BatchUploadProvider");
const { ShopPlanProvider } = await import("@/components/subscriptions/plan-context");
const { ALL_ON } = await import("@server/subscriptions/feature-access.types");

const photo = (i: number, state: BatchPhotoDTO["state"] = "UPLOADED"): BatchPhotoDTO => ({ clientKey: `k${i}`, state, assetId: state === "UPLOADED" ? `a${i}` : null, ref: state === "UPLOADED" ? `https://cdn.example.com/a${i}.jpg` : null });
const group = (id: string, ids: string[], over: Partial<BatchGroupDTO> = {}): BatchGroupDTO => ({
  id, position: 0, label: id, notSure: false, familyKey: null, colours: {}, photoAssetIds: ids, productId: null,
  suggestion: "WAITING", suggestionReason: null, suggestionQueuedAt: null, suggestionStartedAt: null, ...over,
});
const batch = (over: Partial<ListingBatchDTO> = {}): ListingBatchDTO => ({
  id: "b1", state: "UPLOADING", version: 3, startedAt: new Date(), photosPicked: 0, photos: [],
  sort: { requestedAt: null, startedAt: null, failedReason: null, attempts: 0 },
  rows: [], summary: { products: 0, ready: 0, needs: 0, writing: 0, onSale: 0 }, questionCards: [], valueCards: [], lastApply: null, finished: false, closeRequested: false, ...over,
});
const grouped = (groups: BatchGroupDTO[], photos: BatchPhotoDTO[], over: Partial<ListingBatchDTO> = {}) =>
  batch({ state: "GROUPED", photos, rows: groups.map((g) => ({ group: g, product: null, state: "unmade", missing: [], questions: [] })), ...over });

let store = createBatchStore(memoryBatchBackend());
const features = ALL_ON;

function renderScreen(initial: ListingBatchDTO | null, plan = features, orgCode = "NOOR") {
  return render(
    <ShopPlanProvider shop="Noor" features={plan}>
      <BatchUploadProvider orgId="org-1" orgCode={orgCode} store={store}>
        <BatchScreen orgId="org-1" initial={initial} />
      </BatchUploadProvider>
    </ShopPlanProvider>,
  );
}

const files = (n: number) => Array.from({ length: n }, (_, i) => new File([new Uint8Array(10)], `img${i}.jpg`, { type: "image/jpeg" }));
const choose = (list: File[]) => {
  const input = document.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
  fireEvent.change(input, { target: { files: list } });
};

beforeEach(() => {
  vi.useRealTimers();
  Object.values(api).forEach((fn) => fn.mockReset());
  direct.mockReset();
  usageRead.mockReset();
  usageRead.mockResolvedValue({ standing: null });
  online = true;
  store = createBatchStore(memoryBatchBackend());
  api.current.mockResolvedValue({ batch: null });
  api.start.mockResolvedValue({ id: "b1", state: "UPLOADING", version: 1, startedAt: new Date(), created: true });
  api.registerPhotos.mockResolvedValue({ photosPicked: 0 });
  api.reportPhoto.mockResolvedValue({ ok: true });
  api.sort.mockResolvedValue({ state: "SORTING", version: 5 });
  api.sortMyself.mockResolvedValue({ state: "GROUPED", version: 5 });
  api.saveGroups.mockResolvedValue({ state: "GROUPED", version: 6, groups: [] });
  api.make.mockResolvedValue({ state: "MAKING", version: 7 });
  let n = 0;
  direct.mockImplementation(async () => ({ url: "https://cdn.example.com/x.jpg", assetId: `asset-${(n += 1)}`, reused: false }));
});

describe("B1 pick (spec A2, A3)", () => {
  it("shows the first-use words and nothing is made until Sort into products (A2)", async () => {
    renderScreen(null);
    expect(await screen.findByText("Pick up to 50 photos. We'll sort them into products — up to 20 — and write each one for you to check.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Choose photos/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Take photos/ })).toBeInTheDocument();
    expect(screen.getByText("Writing them counts towards your 150 products a month.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Upload a spreadsheet" })).toHaveAttribute("href", "/org/org-1/products/bulk");
    expect(api.start).not.toHaveBeenCalled();
  });

  it("Sort into products with nothing picked says to choose some photos first (A2)", async () => {
    renderScreen(null);
    fireEvent.click(await screen.findByRole("button", { name: "Sort into products" }));
    expect(await screen.findByText("Choose some photos first.")).toBeInTheDocument();
    expect(api.start).not.toHaveBeenCalled();
  });

  it("picking 60 keeps 50 and says why; the grid shows 12 and +38 more (A2)", async () => {
    renderScreen(null);
    await screen.findByRole("button", { name: /Choose photos/ });
    choose(files(60));
    expect(await screen.findByText("50 photos chosen")).toBeInTheDocument();
    expect(screen.getByText("You picked 60. We kept the first 50 — add the rest in your next batch.")).toBeInTheDocument();
    expect(screen.getByText("About 25 MB of data")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    expect(screen.getByRole("button", { name: "+38 more" })).toBeInTheDocument();
  });

  it("a file that is not a photo is left out and named (A2)", async () => {
    renderScreen(null);
    await screen.findByRole("button", { name: /Choose photos/ });
    choose([...files(2), new File(["x"], "notes.pdf", { type: "application/pdf" })]);
    expect(await screen.findByText("2 photos chosen")).toBeInTheDocument();
    expect(screen.getByText("notes.pdf isn't a photo, so we left it out.")).toBeInTheDocument();
  });

  it("Sort into products keeps the shrunk photos on the device, registers them, uploads one by one, then asks for the sort (A3)", async () => {
    api.current.mockResolvedValue({ batch: batch({ photos: [photo(0), photo(1)] }) });
    renderScreen(null);
    await screen.findByRole("button", { name: /Choose photos/ });
    choose(files(2));
    await screen.findByText("2 photos chosen");
    fireEvent.click(screen.getByRole("button", { name: "Sort into products" }));
    await waitFor(() => expect(api.sort).toHaveBeenCalledWith("org-1", "b1"));
    expect(api.registerPhotos).toHaveBeenCalledTimes(1);
    const [, , registered] = api.registerPhotos.mock.calls[0]!;
    expect(registered).toHaveLength(2);
    expect(registered[0].contentHash).toMatch(/^hash-/);
    expect(direct).toHaveBeenCalledTimes(2);
    expect(api.reportPhoto).toHaveBeenCalledTimes(2);
    expect(api.reportPhoto.mock.calls[0]![3]).toMatchObject({ state: "UPLOADED" });
    // Each shrunk photo was kept until the server confirmed it, then let go.
    expect(await store.list("b1")).toEqual([]);
  });

  it("AI listing off: the screen says sorting is paused and Sort into products sorts by hand, free (R12, B1 Refused)", async () => {
    api.current.mockResolvedValue({ batch: batch({ photos: [photo(0)] }) });
    renderScreen(null, { ...features, aiListing: false });
    expect(await screen.findByText("Sorting and writing are paused: they aren't available right now. You can still make drafts from these photos and sort them yourself.")).toBeInTheDocument();
    choose(files(1));
    await screen.findByText("1 photo chosen");
    fireEvent.click(screen.getByRole("button", { name: "Sort into products" }));
    await waitFor(() => expect(api.sortMyself).toHaveBeenCalledWith("org-1", "b1"));
    expect(api.sort).not.toHaveBeenCalled();
  });

  it("some photos that would not go up ask: Sort the {k} that did, or try them again (B1 Partial)", async () => {
    direct.mockReset();
    let n = 0;
    direct.mockImplementation(async () => {
      n += 1;
      if (n >= 2 && n <= 5) throw new Error("fail");
      return { url: "u", assetId: `asset-${n}`, reused: false };
    });
    api.current.mockResolvedValue({ batch: batch({ photos: [photo(0), photo(1, "FAILED")] }) });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderScreen(null);
    await screen.findByRole("button", { name: /Choose photos/ });
    choose(files(2));
    await screen.findByText("2 photos chosen");
    fireEvent.click(screen.getByRole("button", { name: "Sort into products" }));
    // Three tries after the first, each after a longer wait.
    await act(async () => { await vi.advanceTimersByTimeAsync(14_000); });
    expect(await screen.findByText("1 photo couldn't upload. Sort the 1 that did, or try it again?")).toBeInTheDocument();
    expect(api.sort).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sort the 1" }));
    await waitFor(() => expect(api.sort).toHaveBeenCalled());
  }, 15_000);

  it("a batch on another device reads Uploading on your phone, with no picker (B1 Stale)", async () => {
    renderScreen(batch({ photos: [photo(0), photo(1, "WAITING"), photo(2, "WAITING")] }));
    expect(await screen.findByText("Uploading on your phone · 2 of 3")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sort into products" })).not.toBeInTheDocument();
  });

  it("photos this phone no longer holds offer Choose again or Carry on (B1 Stale)", async () => {
    await store.markHere("b1");
    api.current.mockResolvedValue({ batch: batch({ photos: [photo(0), photo(1, "WAITING"), photo(2, "WAITING")] }) });
    renderScreen(batch({ photos: [photo(0), photo(1, "WAITING"), photo(2, "WAITING")] }));
    expect(await screen.findByText("2 photos are only on the phone they were picked on. Choose them again, or carry on without them.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Carry on" }));
    await waitFor(() => expect(api.sort).toHaveBeenCalled());
    expect(api.reportPhoto).toHaveBeenCalledWith("org-1", "b1", "k1", { state: "FAILED" });
    expect(api.reportPhoto).toHaveBeenCalledWith("org-1", "b1", "k2", { state: "FAILED" });
  });

  it("closing the app at photo 2 and reopening carries on from photo 3 (spec A3)", async () => {
    // What the closed app left: photos 3 and 4 are still on the device; 1 and 2 the server already has.
    const kept = (i: number) => ({ orgId: "org-1", batchId: "b1", clientKey: `k${i}`, file: new Blob(["x"]), name: `p${i}.jpg`, type: "image/jpeg", hash: `h${i}` });
    await store.putAll([kept(0), kept(1), kept(2), kept(3)]);
    await store.markHere("b1");
    const open = batch({ photos: [photo(0), photo(1), photo(2, "WAITING"), photo(3, "WAITING")] });
    api.current.mockResolvedValue({ batch: open });
    renderScreen(open);
    await waitFor(() => expect(direct).toHaveBeenCalledTimes(2));
    expect(api.registerPhotos.mock.calls[0]![2].map((p: { clientKey: string }) => p.clientKey)).toEqual(["k2", "k3"]);
    expect(api.reportPhoto.mock.calls.map((c) => c[2])).toEqual(["k2", "k3"]);
    await waitFor(async () => expect(await store.list("b1")).toEqual([]));
  });

  it("uploading carries on after the batch screen unmounts, because the provider holds it (spec A3, R2)", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => void (release = resolve));
    direct.mockReset();
    direct.mockImplementation(async () => { await gate; return { url: "u", assetId: "asset-x", reused: false }; });
    api.current.mockResolvedValue({ batch: batch({ photos: [photo(0, "WAITING")] }) });
    const view = render(
      <ShopPlanProvider shop="Noor" features={features}>
        <BatchUploadProvider orgId="org-1" orgCode="NOOR" store={store}>
          <BatchScreen orgId="org-1" initial={null} />
          <p>another page</p>
        </BatchUploadProvider>
      </ShopPlanProvider>,
    );
    await screen.findByRole("button", { name: /Choose photos/ });
    choose(files(1));
    await screen.findByText("1 photo chosen");
    fireEvent.click(screen.getByRole("button", { name: "Sort into products" }));
    await waitFor(() => expect(direct).toHaveBeenCalledTimes(1));
    // Leave the batch screen for another page of the portal: the provider stays.
    view.rerender(
      <ShopPlanProvider shop="Noor" features={features}>
        <BatchUploadProvider orgId="org-1" orgCode="NOOR" store={store}>
          <p>another page</p>
        </BatchUploadProvider>
      </ShopPlanProvider>,
    );
    await act(async () => release());
    await waitFor(() => expect(api.reportPhoto).toHaveBeenCalledTimes(1));
    expect(api.reportPhoto.mock.calls[0]![3]).toMatchObject({ state: "UPLOADED", assetId: "asset-x" });
  });

  it("offline: the line says it will carry on when the connection is back (B1 Retryable)", async () => {
    online = false;
    await store.markHere("b1");
    renderScreen(batch({ photos: [photo(0), photo(1, "WAITING")] }));
    expect(await screen.findByText(/Waiting for a connection — 1 of 2 uploaded\. We'll carry on when you're back\./)).toBeInTheDocument();
  });
});

describe("B2 sorting", () => {
  it("shows the status card and the way back to products (B2 First use)", async () => {
    renderScreen(batch({ state: "SORTING", sort: { requestedAt: new Date(), startedAt: new Date(), failedReason: null, attempts: 1 } }));
    expect(await screen.findByText("Sorting your photos into products…")).toBeInTheDocument();
    expect(screen.getByText("Usually a few minutes. You can leave — we'll keep going, and it's on your home when it's done.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to products" })).toHaveAttribute("href", "/org/org-1/products");
    expect(screen.queryByRole("button", { name: "Sort them myself" })).not.toBeInTheDocument();
  });

  it("a failed Sort them myself shows its words and a Try again button that sorts again (U5 leftover)", async () => {
    const old = new Date(Date.now() - 31 * 60_000);
    renderScreen(batch({ state: "SORTING", sort: { requestedAt: old, startedAt: null, failedReason: null, attempts: 1 } }));
    api.sortMyself.mockRejectedValueOnce(new Error("down"));
    fireEvent.click(await screen.findByRole("button", { name: "Sort them myself" }));
    expect(await screen.findByText("Couldn't start sorting just now. Your photos are kept. Try again.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(api.sortMyself).toHaveBeenCalledTimes(2));
  });

  it("a shop with no code is told so, with no batch started and no upload sent (U5 leftover)", async () => {
    renderScreen(null, features, "");
    choose(files(1));
    fireEvent.click(await screen.findByRole("button", { name: "Sort into products" }));
    expect(await screen.findByText(/no shop code yet/)).toBeInTheDocument();
    expect(api.start).not.toHaveBeenCalled();
    expect(direct).not.toHaveBeenCalled();
  });

  it("B1 Refused: a spend limit already reached is named on the pick screen before any sort, with AI listing on (acceptance 8c)", async () => {
    usageRead.mockResolvedValue({ standing: { reason: "SHOP_DAY", until: null } });
    renderScreen(null);
    expect(await screen.findByText("Sorting and writing are paused: today's 50 are used — more from midnight. You can still make drafts from these photos and sort them yourself.")).toBeInTheDocument();
  });

  it("after 30 minutes waiting it offers Sort them myself (Q13)", async () => {
    const old = new Date(Date.now() - 31 * 60_000);
    renderScreen(batch({ state: "SORTING", sort: { requestedAt: old, startedAt: null, failedReason: null, attempts: 1 } }));
    expect(await screen.findByText("Taking longer than usual. Sort them yourself now?")).toBeInTheDocument();
    expect(screen.getByText(/Waiting to start · 31 minutes/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sort them myself" }));
    await waitFor(() => expect(api.sortMyself).toHaveBeenCalledWith("org-1", "b1"));
  });

  it("past 5 minutes running it says it is busy (B2 Slow)", async () => {
    const old = new Date(Date.now() - 6 * 60_000);
    renderScreen(batch({ state: "SORTING", sort: { requestedAt: old, startedAt: old, failedReason: null, attempts: 1 } }));
    expect(await screen.findByText("Still sorting — it's busy right now.")).toBeInTheDocument();
  });
});

describe("B3 check the groups (spec A4)", () => {
  const photos = Array.from({ length: 5 }, (_, i) => photo(i));
  const kurta = group("Kurta", ["a0", "a1", "a2"], { position: 0, familyKey: "f", colours: { a0: "Green", a1: "Blue", a2: "Maroon" } });
  const bag = group("Potli bag", ["a3"], { position: 1 });
  const unsure = group("Not sure", ["a4"], { position: 2, notSure: true });
  const open = () => grouped([kurta, bag, unsure], photos);

  it("shows how many products were found, a family tag with its colours, and Not sure at the bottom (B3 First use, Partial)", async () => {
    renderScreen(open());
    expect(await screen.findByText("We found 2 products")).toBeInTheDocument();
    expect(screen.getByText("Family · 3 colours")).toBeInTheDocument();
    expect(screen.getByText("Green")).toBeInTheDocument();
    expect(screen.getByText("Not sure · 1 photo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make 4 drafts" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make a product" })).toBeInTheDocument();
  });

  it("moving a photo from Not sure into a group shows at once, before any draft is made (A4)", async () => {
    renderScreen(open());
    await screen.findByText("We found 2 products");
    const notSure = screen.getByText("Not sure · 1 photo").closest("div")!;
    fireEvent.click(within(notSure).getByRole("checkbox"));
    fireEvent.click(await screen.findByRole("button", { name: "Move to…" }));
    fireEvent.click(await screen.findByRole("button", { name: "Potli bag" }));
    await waitFor(() => expect(screen.queryByText(/^Not sure · /)).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Make 4 drafts" })).toBeInTheDocument();
    expect(screen.getByText("Potli bag").closest("article")!.querySelectorAll("li")).toHaveLength(2);
    expect(api.make).not.toHaveBeenCalled();
    await waitFor(() => expect(api.saveGroups).toHaveBeenCalled());
    const [, , version, sent] = api.saveGroups.mock.calls.at(-1)!;
    expect(version).toBe(3);
    expect(sent.find((g: { label: string }) => g.label === "Potli bag").photoAssetIds).toEqual(["a3", "a4"]);
  });

  it("Join with… merges two groups and Remove group drops one, both before Make drafts (A4)", async () => {
    renderScreen(open());
    await screen.findByText("We found 2 products");
    const bagCard = screen.getByText("Potli bag").closest("article")!;
    fireEvent.click(within(bagCard).getByRole("button", { name: "Join with…" }));
    fireEvent.click(await screen.findByRole("button", { name: "Kurta" }));
    await waitFor(() => expect(screen.getByText("We found 1 product")).toBeInTheDocument());
    const left = screen.getByText("Kurta").closest("article")!;
    fireEvent.click(within(left).getByRole("button", { name: "Remove group" }));
    await waitFor(() => expect(screen.queryByText("Kurta")).not.toBeInTheDocument());
    expect(api.make).not.toHaveBeenCalled();
  });

  it("'Not the same design' turns a family into separate products (A4)", async () => {
    renderScreen(open());
    await screen.findByText("We found 2 products");
    fireEvent.click(screen.getByRole("button", { name: "Not the same design" }));
    await waitFor(() => expect(screen.getByText("We found 4 products")).toBeInTheDocument());
    expect(screen.queryByText("Family · 3 colours")).not.toBeInTheDocument();
  });

  it("Make drafts sends the groups first and then makes (B3 Success)", async () => {
    renderScreen(open());
    fireEvent.click(await screen.findByRole("button", { name: "Make 4 drafts" }));
    await waitFor(() => expect(api.make).toHaveBeenCalledWith("org-1", "b1"));
  });

  it("a failed Make says the groups are kept and offers Try again (B3 Retryable)", async () => {
    api.make.mockRejectedValue(new Error("down"));
    renderScreen(open());
    fireEvent.click(await screen.findByRole("button", { name: "Make 4 drafts" }));
    expect(await screen.findByText("Couldn't make the drafts just now. Your groups are kept. Try again.")).toBeInTheDocument();
  });

  it("more than 20 products says so and keeps the groups (B3 Refused)", async () => {
    const many = Array.from({ length: 21 }, (_, i) => group(`G${i}`, [`a${i}`], { position: i }));
    renderScreen(grouped(many, many.map((g, i) => photo(i))));
    expect(await screen.findByText("A batch makes up to 20 products. Join some groups, or remove some for your next batch.")).toBeInTheDocument();
  });

  it("Make drafts does nothing while the groups make more than 20 products (review)", async () => {
    const many = Array.from({ length: 21 }, (_, i) => group(`G${i}`, [`a${i}`], { position: i }));
    renderScreen(grouped(many, many.map((g, i) => photo(i))));
    fireEvent.click(await screen.findByRole("button", { name: "Make 21 drafts" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(api.make).not.toHaveBeenCalled();
  });

  it("every photo in one group after a failed sort says so, with Try sorting again once (R11, A9)", async () => {
    const one = group("All photos", ["a0", "a1"], { position: 0 });
    renderScreen(grouped([one], [photo(0), photo(1)], { sort: { requestedAt: null, startedAt: null, failedReason: "SERVICE", attempts: 1 } }));
    expect(await screen.findByText("We couldn't sort these. Every photo is in one group — sort them yourself.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try sorting again" }));
    await waitFor(() => expect(api.sort).toHaveBeenCalledWith("org-1", "b1"));
  });

  it("no more tries after the second sort, and a paused sort says why (R11, R12)", async () => {
    const one = group("All photos", ["a0"], { position: 0 });
    const { unmount } = renderScreen(grouped([one], [photo(0)], { sort: { requestedAt: null, startedAt: null, failedReason: "SERVICE", attempts: 2 } }));
    await screen.findByText("We couldn't sort these. Every photo is in one group — sort them yourself.");
    expect(screen.queryByRole("button", { name: "Try sorting again" })).not.toBeInTheDocument();
    unmount();
    renderScreen(grouped([one], [photo(0)], { sort: { requestedAt: null, startedAt: null, failedReason: "PAUSED:SHOP_DAY", attempts: 1 } }));
    expect(await screen.findByText("Sorting is paused: today's 50 are used — more from midnight. Sort them yourself below.")).toBeInTheDocument();
  });

  it("every photo removed reads No photos left (B3 Empty)", async () => {
    renderScreen(grouped([], []));
    expect(await screen.findByText("No photos left. Choose photos to start again.")).toBeInTheDocument();
  });

  it("removing every photo is saved as an empty list, so it holds after a reload (B3 Empty)", async () => {
    renderScreen(grouped([group("Potli bag", ["a3"], { position: 0 })], [photo(3)]));
    await screen.findByText("We found 1 product");
    fireEvent.click(within(screen.getByText("Potli bag").closest("article")!).getByRole("button", { name: "Remove group" }));
    expect(await screen.findByText("No photos left. Choose photos to start again.")).toBeInTheDocument();
    await waitFor(() => expect(api.saveGroups).toHaveBeenCalled());
    expect(api.saveGroups.mock.calls.at(-1)![3]).toEqual([]);
  });

  it("a batch changed on another device says to reload (B3 Stale, D4)", async () => {
    const { ApiError } = await import("@/lib/api-error");
    api.saveGroups.mockRejectedValue(new ApiError("These groups changed on another device. Reload to see them.", 409));
    renderScreen(open());
    await screen.findByText("We found 2 products");
    fireEvent.click(screen.getByText("Potli bag").closest("article")!.querySelector("button[aria-label], button")!);
    fireEvent.click(within(screen.getByText("Potli bag").closest("article")!).getByRole("button", { name: "Remove group" }));
    expect(await screen.findByText("These groups changed on another device. Reload to see them.")).toBeInTheDocument();
  });
});
