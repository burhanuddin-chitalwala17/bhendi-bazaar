/**
 * B3 on a desktop (`lg:`): a photo is dragged onto a group as well as moved by tap and Move to… (ux.md B3 Phone / tablet / desktop,
 * U5 review). The move is the same edit, so what the server is sent is the same list.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BatchGroupDTO, BatchPhotoDTO, ListingBatchDTO } from "@server/listing/bulk/batch.types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/core/useMediaQuery", async (actual) => ({
  ...(await actual<typeof import("@/hooks/core/useMediaQuery")>()),
  useMediaQuery: () => true,
  useIsTabletUp: () => true,
}));
const api = { saveGroups: vi.fn(), make: vi.fn(), sort: vi.fn(), close: vi.fn() };
vi.mock("@/components/listing/bulk/batchApiClient", () => ({ batchApiClient: api }));

const { CheckGroups } = await import("@/components/listing/bulk/CheckGroups");
const { useGroupEdits } = await import("@/components/listing/bulk/useGroupEdits");

const photo = (i: number): BatchPhotoDTO => ({ clientKey: `k${i}`, state: "UPLOADED", assetId: `a${i}`, ref: `https://cdn.example.com/a${i}.jpg` });
const group = (id: string, ids: string[], over: Partial<BatchGroupDTO> = {}): BatchGroupDTO => ({
  id, position: 0, label: id, notSure: false, familyKey: null, colours: {}, photoAssetIds: ids, productId: null,
  suggestion: "WAITING", suggestionReason: null, suggestionQueuedAt: null, suggestionStartedAt: null, ...over,
});
const batch = (): ListingBatchDTO => ({
  id: "b1", state: "GROUPED", version: 3, startedAt: new Date(), photosPicked: 3, photos: [photo(0), photo(1), photo(2)],
  sort: { requestedAt: null, startedAt: null, failedReason: null, attempts: 1 },
  rows: [group("Kurta", ["a0", "a1"]), group("Bag", ["a2"])].map((g) => ({ group: g, product: null, state: "unmade" as const, missing: [], questions: [] })),
  summary: { products: 0, ready: 0, needs: 0, writing: 0, onSale: 0 }, questionCards: [], valueCards: [], lastApply: null, finished: false, closeRequested: false,
});

function Harness() {
  const b = batch();
  const edits = useGroupEdits("org-1", b);
  return <CheckGroups batch={b} edits={edits} refs={new Map(b.photos.map((p) => [p.assetId!, p.ref!]))} makeState="idle" canSort sortAgainBusy={false} onMake={vi.fn()} onSortAgain={vi.fn()} onChoosePhotos={vi.fn()} onReload={vi.fn()} />;
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  api.saveGroups.mockResolvedValue({ state: "GROUPED", version: 4, groups: [] });
});

describe("B3 drag on a desktop (U5 review item 1)", () => {
  it("dragging a photo onto another group moves it, and the same list is saved as a Move to… would send", async () => {
    render(<Harness />);
    await screen.findByText("We found 2 products");
    const kurta = screen.getByText("Kurta").closest("article")!;
    const bag = screen.getByText("Bag").closest("article")!;
    const dragged = within(kurta).getAllByRole("listitem")[1]!;
    expect(dragged).toHaveAttribute("draggable", "true");
    const data = new Map<string, string>();
    const transfer = { types: [] as string[], setData: (k: string, v: string) => { data.set(k, v); transfer.types.push(k); }, getData: (k: string) => data.get(k) ?? "", effectAllowed: "" };
    fireEvent.dragStart(dragged, { dataTransfer: transfer });
    fireEvent.dragOver(bag, { dataTransfer: transfer });
    fireEvent.drop(bag, { dataTransfer: transfer });
    await waitFor(() => expect(within(screen.getByText("Bag").closest("article")!).getAllByRole("listitem")).toHaveLength(2));
    await waitFor(() => expect(api.saveGroups).toHaveBeenCalled());
    const sent = api.saveGroups.mock.calls.at(-1)![3];
    expect(sent.find((g: { label: string }) => g.label === "Bag").photoAssetIds).toEqual(["a2", "a1"]);
  });

  it("a drop that is not one of our photos does nothing", async () => {
    render(<Harness />);
    await screen.findByText("We found 2 products");
    const bag = screen.getByText("Bag").closest("article")!;
    fireEvent.drop(bag, { dataTransfer: { types: ["text/plain"], getData: () => "hello" } });
    expect(api.saveGroups).not.toHaveBeenCalled();
  });
});
