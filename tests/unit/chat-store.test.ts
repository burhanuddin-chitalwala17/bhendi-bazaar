/** The chat's device state (listing-chat D3, U5): a card's picks and the sets waiting to go, and the one database's upgrade path. */
import { describe, expect, it } from "vitest";
import { createChatStore, memoryChatBackend, type CardWork, type QueuedSet } from "@/lib/offline/draft-store";
import { OFFLINE_STORES, OFFLINE_VERSION, upgradeOfflineDb } from "@/lib/offline/offline-db";

const work = (over: Partial<CardWork> = {}): CardWork => ({ answers: {}, skipped: [], notSure: [], muted: [], ...over });
const set = (id: string, at: number): Omit<QueuedSet, "key"> => ({ productId: "p1", input: { setId: id, setKind: "ANSWERS", answers: { fabric: "cotton" } }, wasOnSale: false, at });

describe("a card's picks stay on the phone (A3, Q14)", () => {
  it("keeps what was picked for the next visit and gives none to another product or card (A3)", async () => {
    const store = createChatStore(memoryChatBackend(), memoryChatBackend());
    await store.savePicks("p1", "answers", work({ answers: { fit: "straight" }, skipped: ["care"] }));
    expect(await store.loadPicks("p1", "answers")).toMatchObject({ answers: { fit: "straight" }, skipped: ["care"] });
    expect((await store.loadPicks("p2", "answers")).answers).toEqual({});
    expect((await store.loadPicks("p1", "marketplace")).answers).toEqual({});
  });

  it("drops the row when nothing is held, so an emptied card leaves nothing behind", async () => {
    const picks = memoryChatBackend<CardWork>();
    const store = createChatStore(picks, memoryChatBackend());
    await store.savePicks("p1", "answers", work({ answers: { fit: "straight" } }));
    await store.savePicks("p1", "answers", work());
    expect(await picks.all()).toEqual([]);
  });

  it("never throws when the phone refuses storage: the chat keeps working", async () => {
    const broken = { get: async () => { throw new Error("blocked"); }, put: async () => { throw new Error("blocked"); }, delete: async () => { throw new Error("blocked"); }, all: async () => { throw new Error("blocked"); } };
    const store = createChatStore(broken, broken);
    await expect(store.savePicks("p1", "answers", work({ answers: { a: "b" } }))).resolves.toBeUndefined();
    expect((await store.loadPicks("p1", "answers")).answers).toEqual({});
    expect(await store.queued("p1")).toEqual([]);
    expect((await createChatStore(null, null).loadPicks("p1", "answers")).answers).toEqual({});
  });
});

describe("sets waiting to go (A15, C9)", () => {
  it("come back in the order they were made, only for their own product (A15)", async () => {
    const store = createChatStore(memoryChatBackend(), memoryChatBackend());
    await store.queue("p1", set("late-one", 20));
    await store.queue("p1", set("early-one", 10));
    await store.queue("p2", { ...set("other-product", 5), productId: "p2" });
    expect((await store.queued("p1")).map((s) => s.input.setId)).toEqual(["early-one", "late-one"]);
  });

  it("a taken set leaves the line", async () => {
    const store = createChatStore(memoryChatBackend(), memoryChatBackend());
    await store.queue("p1", set("one-one-1", 1));
    await store.unqueue("p1", "one-one-1");
    expect(await store.queued("p1")).toEqual([]);
  });
});

describe("the one device database's upgrade (D3)", () => {
  const fakeDb = (have: string[]) => {
    const names = new Set(have);
    const made: string[] = [];
    return { made, objectStoreNames: { contains: (n: string) => names.has(n) } as DOMStringList, createObjectStore: (n: string) => (made.push(n), {} as IDBObjectStore) };
  };

  it("is version 5 and names the video's table beside the six that were there", () => {
    expect(OFFLINE_VERSION).toBe(5);
    expect(Object.values(OFFLINE_STORES).sort()).toEqual(["batchDevice", "batchPhotos", "chatPicks", "chatSets", "queue", "videoUploads", "voiceNotes"]);
  });

  it("from version 3 it makes the chat's two and the video's and leaves every table a device has", () => {
    const db = fakeDb(["queue", "voiceNotes", "batchPhotos", "batchDevice"]);
    upgradeOfflineDb(db);
    expect(db.made.sort()).toEqual(["chatPicks", "chatSets", "videoUploads"]);
  });

  it("from version 4 it makes only the video's one (video-input A2)", () => {
    const db = fakeDb(["queue", "voiceNotes", "batchPhotos", "batchDevice", "chatPicks", "chatSets"]);
    upgradeOfflineDb(db);
    expect(db.made).toEqual(["videoUploads"]);
  });

  it("from version 1 it makes every table the device lacks and touches the queue it holds", () => {
    const db = fakeDb(["queue"]);
    upgradeOfflineDb(db);
    expect(db.made.sort()).toEqual(["batchDevice", "batchPhotos", "chatPicks", "chatSets", "videoUploads", "voiceNotes"]);
  });

  it("from version 2 with the voice table or with the batch tables it makes the rest and never one it has", () => {
    const voice = fakeDb(["queue", "voiceNotes"]);
    upgradeOfflineDb(voice);
    expect(voice.made.sort()).toEqual(["batchDevice", "batchPhotos", "chatPicks", "chatSets", "videoUploads"]);
    const batch = fakeDb(["queue", "batchPhotos", "batchDevice"]);
    upgradeOfflineDb(batch);
    expect(batch.made.sort()).toEqual(["chatPicks", "chatSets", "videoUploads", "voiceNotes"]);
  });

  it("on a new device it makes all seven", () => {
    const db = fakeDb([]);
    upgradeOfflineDb(db);
    expect(db.made).toHaveLength(7);
  });
});
