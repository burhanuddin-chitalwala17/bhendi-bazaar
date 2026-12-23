/** Photos added with no connection wait on the device and upload when it returns (listing-drafts D17; spec A14, R14). */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDraftStore, memoryBackend } from "@/lib/offline/draft-store";

const batch = vi.fn();
vi.mock("@/lib/image/upload-batch", () => ({ uploadBatch: (...args: unknown[]) => batch(...args) }));
if (!URL.createObjectURL) URL.createObjectURL = () => "blob:x";
if (!URL.revokeObjectURL) URL.revokeObjectURL = () => undefined;

const { useWaitingPhotos } = await import("@/components/shared/forms/product/useWaitingPhotos");

const file = (name: string, type = "image/jpeg") => new File(["x"], name, { type });
const endpoints = { token: "/t", confirm: "/c" } as never;

function setup(online: boolean) {
  const store = createDraftStore(memoryBackend());
  const uploaded = vi.fn();
  const view = renderHook(
    ({ on }) => useWaitingPhotos({ store, queueKey: "new:org-1", online: on, endpoints, pathFor: (f) => f.name, onUploaded: uploaded }),
    { initialProps: { on: online } },
  );
  return { store, uploaded, view };
}

beforeEach(() => batch.mockReset());

describe("photos waiting on the device (spec A14)", () => {
  it("a photo added offline is a 'Waiting to upload' tile, kept in the store, and nothing is sent (A14)", async () => {
    const { store, view, uploaded } = setup(false);
    await act(async () => void (await view.result.current.add([file("a.jpg")])));
    expect(view.result.current.tiles).toMatchObject([{ name: "a.jpg", status: "waiting" }]);
    expect((await store.load("new:org-1")).photos).toHaveLength(1);
    expect(batch).not.toHaveBeenCalled();
    expect(uploaded).not.toHaveBeenCalled();
  });

  it("when the connection returns the photo uploads, joins the gallery and leaves the queue (A14)", async () => {
    batch.mockResolvedValue({ urls: ["https://cdn/a.jpg"], assetIds: [null], failed: [], firstError: null, reused: 0 });
    const { store, view, uploaded } = setup(false);
    await act(async () => void (await view.result.current.add([file("a.jpg")])));
    view.rerender({ on: true });
    await waitFor(() => expect(uploaded).toHaveBeenCalledWith(["https://cdn/a.jpg"]));
    await waitFor(() => expect(view.result.current.tiles).toEqual([]));
    expect((await store.load("new:org-1")).photos).toEqual([]);
  });

  it("a photo that cannot upload is 'Couldn't upload' with Try again, and stays queued (A14)", async () => {
    batch.mockResolvedValue({ urls: [undefined], assetIds: [null], failed: ["a.jpg"], firstError: "Network", reused: 0 });
    const { store, view } = setup(true);
    await act(async () => void (await view.result.current.add([file("a.jpg")])));
    await waitFor(() => expect(view.result.current.tiles[0]?.status).toBe("failed"));
    expect((await store.load("new:org-1")).photos).toHaveLength(1);
    batch.mockResolvedValue({ urls: ["https://cdn/a.jpg"], assetIds: [null], failed: [], firstError: null, reused: 0 });
    await act(async () => void (await view.result.current.retry(view.result.current.tiles[0].id)));
    await waitFor(() => expect(view.result.current.tiles).toEqual([]));
  });

  it("a file the store would refuse is refused for itself with its reason, and is never queued (A14)", async () => {
    const { store, view } = setup(false);
    await act(async () => void (await view.result.current.add([file("notes.pdf", "application/pdf")])));
    expect(view.result.current.tiles[0]).toMatchObject({ status: "refused", name: "notes.pdf" });
    expect(view.result.current.tiles[0].reason).toMatch(/Invalid file type/);
    expect((await store.load("new:org-1")).photos).toEqual([]);
  });

  it("Remove drops a tile and its queued bytes (A14)", async () => {
    const { store, view } = setup(false);
    await act(async () => void (await view.result.current.add([file("a.jpg"), file("b.jpg")])));
    await act(async () => void (await view.result.current.remove(view.result.current.tiles[0].id)));
    expect(view.result.current.tiles.map((t) => t.name)).toEqual(["b.jpg"]);
    expect((await store.load("new:org-1")).photos).toHaveLength(1);
  });

  it("photos queued before the tab was closed come back as tiles on the next visit (A14)", async () => {
    const store = createDraftStore(memoryBackend());
    await store.addPhotos("d1", [{ id: "p1", file: new Blob(["x"]), name: "a.jpg", type: "image/jpeg", slot: null }]);
    const { result } = renderHook(() => useWaitingPhotos({ store, queueKey: "d1", online: false, endpoints, pathFor: (f) => f.name, onUploaded: vi.fn() }));
    await waitFor(() => expect(result.current.tiles).toMatchObject([{ id: "p1", status: "waiting" }]));
  });
});
