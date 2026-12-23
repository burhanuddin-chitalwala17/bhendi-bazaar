/** The device's queue for a draft (listing-drafts D17): typing and photos wait here until the connection returns (spec A14, R14). */
import { describe, expect, it } from "vitest";
import { createDraftStore, createVoiceStore, memoryBackend, memoryVoiceBackend, VOICE_KEEP_MS } from "@/lib/offline/draft-store";

const photo = (id: string) => ({ id, file: new Blob(["x"]), name: `${id}.jpg`, type: "image/jpeg", slot: null });

describe("the draft store (spec A14)", () => {
  it("keeps typing a closed tab would have lost, later words winning (A14)", async () => {
    const store = createDraftStore(memoryBackend());
    await store.setChanges("d1", { name: "Abay" });
    await store.setChanges("d1", { name: "Abaya", price: 899 });
    expect((await store.load("d1")).changes).toEqual({ name: "Abaya", price: 899 });
  });

  it("clears only the fields a save took, so a later edit of the same field is not dropped (A14)", async () => {
    const store = createDraftStore(memoryBackend());
    await store.setChanges("d1", { name: "Abaya", price: 899 });
    await store.clearChanges("d1", { name: "Abaya" });
    expect((await store.load("d1")).changes).toEqual({ price: 899 });
    await store.setChanges("d1", { price: 999 });
    await store.clearChanges("d1", { price: 899 });
    expect((await store.load("d1")).changes).toEqual({ price: 999 });
  });

  it("holds photos as bytes and lets one go by id (A14)", async () => {
    const store = createDraftStore(memoryBackend());
    await store.addPhotos("d1", [photo("a"), photo("b")]);
    await store.removePhoto("d1", "a");
    expect((await store.load("d1")).photos.map((p) => p.id)).toEqual(["b"]);
  });

  it("moves what waited for a draft that did not exist yet onto the id it was given (A14)", async () => {
    const store = createDraftStore(memoryBackend());
    await store.setChanges("new:org-1", { name: "Abaya" });
    await store.addPhotos("new:org-1", [photo("a")]);
    await store.move("new:org-1", "d9");
    expect((await store.load("new:org-1")).changes).toEqual({});
    const moved = await store.load("d9");
    expect(moved.changes).toEqual({ name: "Abaya" });
    expect(moved.photos).toHaveLength(1);
  });

  it("never throws when the device refuses storage: the form keeps working (A14)", async () => {
    const broken = { get: async () => { throw new Error("blocked"); }, put: async () => { throw new Error("blocked"); }, delete: async () => { throw new Error("blocked"); } };
    const store = createDraftStore(broken);
    await expect(store.setChanges("d1", { name: "x" })).resolves.toBeUndefined();
    expect(await store.load("d1")).toEqual({ changes: {}, photos: [] });
  });

  it("works with no backend at all (a private window)", async () => {
    const store = createDraftStore(null);
    await store.setChanges("d1", { name: "x" });
    expect(await store.load("d1")).toEqual({ changes: {}, photos: [] });
  });
});

describe("a conflict's words across a remount (spec A15)", () => {
  it("keeps the notice with the queue and drops it when cleared (A15)", async () => {
    const store = createDraftStore(memoryBackend());
    await store.setChanges("d1", { price: 899 });
    await store.setNotice("d1", "Aamir changed this product 2 min ago.");
    expect((await store.load("d1")).notice).toBe("Aamir changed this product 2 min ago.");
    await store.setNotice("d1", undefined);
    expect((await store.load("d1")).notice).toBeUndefined();
  });
});

describe("the phone's voice store (voice-input D3, Q11)", () => {
  const note = (userId: string, productId = "p1") => ({ userId, productId, box: "NOTES", factKey: null, blob: new Blob(["a"]), mime: "audio/webm", durationMs: 1000 });

  it("keeps a note for the person who made it and gives it back (A9)", async () => {
    const store = createVoiceStore(memoryVoiceBackend());
    await store.put(note("u1"));
    expect((await store.get("u1", "p1", "NOTES", null))?.durationMs).toBe(1000);
  });

  it("empties what another user left when the store is opened by someone else (A9, shared phone)", async () => {
    const backend = memoryVoiceBackend();
    await createVoiceStore(backend).put(note("u1"));
    const next = createVoiceStore(backend);
    expect(await next.get("u2", "p1", "NOTES", null)).toBeUndefined();
    expect(await backend.all()).toEqual([]);
  });

  it("drops a note older than seven days on the next open (Q11)", async () => {
    const backend = memoryVoiceBackend();
    let at = 1_000;
    const store = createVoiceStore(backend, () => at);
    await store.put(note("u1"));
    at += VOICE_KEEP_MS - 1;
    expect(await store.get("u1", "p1", "NOTES", null)).toBeDefined();
    at += 2;
    expect(await store.get("u1", "p1", "NOTES", null)).toBeUndefined();
  });

  it("clearAll removes every user's notes, for sign-out (D3)", async () => {
    const backend = memoryVoiceBackend();
    const store = createVoiceStore(backend);
    await store.put(note("u1"));
    await store.put(note("u1", "p2"));
    await store.clearAll();
    expect(await backend.all()).toEqual([]);
  });

  it("moves a note made before the product had an id onto its new id (A9)", async () => {
    const store = createVoiceStore(memoryVoiceBackend());
    await store.put(note("u1", "new:org-1"));
    await store.put(note("u1", "p-other"));
    await store.move("u1", "new:org-1", "p9");
    expect((await store.get("u1", "p-other", "NOTES", null))?.productId).toBe("p-other");
    expect(await store.get("u1", "new:org-1", "NOTES", null)).toBeUndefined();
    expect((await store.get("u1", "p9", "NOTES", null))?.productId).toBe("p9");
  });

  it("is no store, not an error, where there is no backend or no signed-in user (A9)", async () => {
    const none = createVoiceStore(null);
    await none.put(note("u1"));
    expect(await none.get("u1", "p1", "NOTES", null)).toBeUndefined();
    const store = createVoiceStore(memoryVoiceBackend());
    await store.put(note(""));
    expect(await store.get("", "p1", "NOTES", null)).toBeUndefined();
  });
});
