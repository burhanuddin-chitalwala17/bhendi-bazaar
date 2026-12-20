/**
 * bulk-photo-drop U5: the rules under B1 to B3 that need no screen. Each test name carries its acceptance id.
 */
import { describe, expect, it } from "vitest";
import { takePicks } from "@/components/listing/bulk/picks";
import { TILE, tilesOf, type LocalPhoto } from "@/components/listing/bulk/batch-tiles";
import { ageWords, megabytes, minutesLeft, nextMonthName, pauseReasonWords, sortFailureOf } from "@/components/listing/bulk/bulk-words";
import {
  fromBatch, joinGroups, movePhotos, notSameDesign, productsOf, removeGroup, removePhotos, splitGroup, toWrite, type EditGroup,
} from "@/components/listing/bulk/group-edits";
import { fitWithin } from "@/lib/image/shrink";
import { createBatchStore, memoryBatchBackend } from "@/lib/offline/batch-store";
import { SEND, uploadAll, type UploaderDeps } from "@/components/listing/bulk/batch-uploader";
import { PHOTO_STATE, type BatchGroupDTO, type BatchPhotoDTO } from "@server/listing/bulk/batch.types";

const file = (name: string, type = "image/jpeg") => ({ name, type });
const group = (key: string, ids: string[], over: Partial<EditGroup> = {}): EditGroup => ({ key, label: key, notSure: false, familyKey: null, colours: {}, photoAssetIds: ids, ...over });

describe("picking keeps 50 photos and says why (spec A2)", () => {
  it("keeps the first 50 of 60 and reports how many were picked (A2)", () => {
    const picked = Array.from({ length: 60 }, (_, i) => file(`p${i}.jpg`));
    const out = takePicks(picked, 0);
    expect(out.kept).toHaveLength(50);
    expect(out.kept[0]!.name).toBe("p0.jpg");
    expect(out.kept[49]!.name).toBe("p49.jpg");
    expect(out.picked).toBe(60);
  });

  it("counts photos already held in the batch against the 50 (A2)", () => {
    const out = takePicks(Array.from({ length: 10 }, (_, i) => file(`p${i}.jpg`)), 45);
    expect(out.kept).toHaveLength(5);
    expect(out.picked).toBe(55);
  });

  it("says nothing about a count when everything fits, and leaves out a file that is not a photo by name (A2)", () => {
    const out = takePicks([file("a.jpg"), file("notes.pdf", "application/pdf")], 0);
    expect(out.kept.map((f) => f.name)).toEqual(["a.jpg"]);
    expect(out.notPhotos).toEqual(["notes.pdf"]);
    expect(out.picked).toBeNull();
  });
});

describe("the size shown before upload is computed from the shrunk photos (spec A3)", () => {
  it("30 photos of about half a megabyte read about 15 MB (A3)", () => {
    expect(megabytes(30 * 500_000)).toBe(15);
    expect(megabytes(0)).toBe(0);
    expect(megabytes(100)).toBe(1);
  });

  it("shrinks to a 1,600-pixel long edge and never enlarges (A3)", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("says minutes left only after the first five photos (A3, B1 Slow)", () => {
    expect(minutesLeft([1000, 1000, 1000, 1000], 20)).toBeNull();
    expect(minutesLeft([6000, 6000, 6000, 6000, 6000], 20)).toBe(2);
    expect(minutesLeft([6000, 6000, 6000, 6000, 6000], 0)).toBeNull();
  });
});

describe("the offline store keeps a photo until the server has it (spec A3, H1)", () => {
  const photo = (clientKey: string, batchId = "b1") => ({ orgId: "o1", batchId, clientKey, file: new Blob(["x"]), name: `${clientKey}.jpg`, type: "image/jpeg", hash: null });

  it("lists what a batch still holds and forgets a photo once removed (A3)", async () => {
    const store = createBatchStore(memoryBatchBackend());
    await store.putAll([photo("a"), photo("b"), photo("c", "b2")]);
    expect((await store.list("b1")).map((p) => p.clientKey)).toEqual(["a", "b"]);
    await store.remove("b1", "a");
    expect((await store.list("b1")).map((p) => p.clientKey)).toEqual(["b"]);
    expect(await store.batchIds("o1")).toEqual(["b1", "b2"]);
  });

  it("a shop's resume sees only its own batches, so switching shop never clears another's queue (review)", async () => {
    const store = createBatchStore(memoryBatchBackend());
    await store.putAll([photo("a"), { ...photo("z", "b9"), orgId: "o2" }]);
    expect(await store.batchIds("o1")).toEqual(["b1"]);
    expect(await store.batchIds("o2")).toEqual(["b9"]);
  });

  it("remembers which batches this device began, and clear forgets the batch (A3)", async () => {
    const store = createBatchStore(memoryBatchBackend());
    await store.putAll([photo("a")]);
    await store.markHere("b1");
    expect(await store.beganHere("b1")).toBe(true);
    await store.clear("b1");
    expect(await store.list("b1")).toEqual([]);
    expect(await store.beganHere("b1")).toBe(false);
  });

  it("a store that refuses loses the queue, never the screen (A3)", async () => {
    const refusing = {
      all: async () => { throw new Error("no"); }, put: async () => { throw new Error("no"); }, delete: async () => { throw new Error("no"); },
      devices: async () => { throw new Error("no"); }, markDevice: async () => { throw new Error("no"); }, unmarkDevice: async () => { throw new Error("no"); },
    };
    const store = createBatchStore(refusing);
    await expect(store.putAll([photo("a")])).resolves.toBeUndefined();
    expect(await store.list("b1")).toEqual([]);
    expect(await store.beganHere("b1")).toBe(false);
  });
});

describe("the upload queue resumes and retries (spec A3, D2)", () => {
  function world(over: Partial<UploaderDeps> = {}) {
    const sent: string[] = [];
    const reports: Array<[string, string]> = [];
    const confirmed: string[] = [];
    const status: Array<[string, string]> = [];
    let online = true;
    const waiters: Array<() => void> = [];
    const deps: UploaderDeps = {
      send: async ({ clientKey }) => { sent.push(clientKey); return `asset-${clientKey}`; },
      report: async (key, report) => void reports.push([key, report.state]),
      confirmed: async (key) => void confirmed.push(key),
      online: () => online,
      waitOnline: () => new Promise<void>((resolve) => waiters.push(resolve)),
      sleep: async () => undefined,
      onStatus: (key, s) => void status.push([key, s]),
      cancelled: () => false,
      ...over,
    };
    return { deps, sent, reports, confirmed, status, goOffline: () => (online = false), comeBack: () => { online = true; waiters.splice(0).forEach((w) => w()); } };
  }
  const jobs = (...keys: string[]) => keys.map((clientKey) => ({ clientKey, file: new File(["x"], `${clientKey}.jpg`, { type: "image/jpeg" }) }));

  it("sends each photo in order, reports it, then lets the device's copy go (A3)", async () => {
    const w = world();
    const out = await uploadAll(jobs("a", "b", "c"), w.deps);
    expect(w.sent).toEqual(["a", "b", "c"]);
    expect(w.reports).toEqual([["a", PHOTO_STATE.UPLOADED], ["b", PHOTO_STATE.UPLOADED], ["c", PHOTO_STATE.UPLOADED]]);
    expect(w.confirmed).toEqual(["a", "b", "c"]);
    expect(out.uploaded).toEqual(["a", "b", "c"]);
  });

  it("a photo is tried three more times, then reported failed and the rest go on (A3)", async () => {
    let attempts = 0;
    const w = world({ send: async ({ clientKey }) => { if (clientKey === "a") { attempts += 1; throw new Error("boom"); } return `asset-${clientKey}`; } });
    const out = await uploadAll(jobs("a", "b"), w.deps);
    expect(attempts).toBe(4);
    expect(out.failed).toEqual(["a"]);
    expect(out.uploaded).toEqual(["b"]);
    expect(w.reports).toContainEqual(["a", PHOTO_STATE.FAILED]);
    expect(w.confirmed).toEqual(["b"]);
  });

  it("bytes that landed are not sent twice when only the report failed (D2)", async () => {
    let reportCalls = 0;
    const w = world({ report: async () => { reportCalls += 1; if (reportCalls === 1) throw new Error("report down"); } });
    await uploadAll(jobs("a"), w.deps);
    expect(w.sent).toEqual(["a"]);
    expect(reportCalls).toBe(2);
  });

  it("with no connection it waits instead of spending tries, and carries on when back (A3)", async () => {
    const w = world();
    w.goOffline();
    const run = uploadAll(jobs("a", "b"), w.deps);
    await new Promise((r) => setTimeout(r, 0));
    expect(w.sent).toEqual([]);
    w.comeBack();
    const out = await run;
    expect(out.uploaded).toEqual(["a", "b"]);
  });

  it("a cancelled queue stops before the next photo (A3)", async () => {
    let stop = false;
    const w = world({ cancelled: () => stop, send: async ({ clientKey }) => { stop = true; return `asset-${clientKey}`; } });
    const out = await uploadAll(jobs("a", "b", "c"), w.deps);
    expect(out.uploaded).toEqual(["a"]);
    expect(w.status.some(([key, s]) => key === "b" && s === SEND.UPLOADING)).toBe(false);
  });
});

describe("a tile says what the server holds and what the phone is doing (spec A3)", () => {
  const server = (clientKey: string, state: BatchPhotoDTO["state"], ref: string | null = null): BatchPhotoDTO => ({ clientKey, state, assetId: state === PHOTO_STATE.UPLOADED ? `asset-${clientKey}` : null, ref });
  const local = (clientKey: string, status: LocalPhoto["status"]): LocalPhoto => ({ clientKey, name: clientKey, bytes: 1, preview: `blob:${clientKey}`, status });

  it("uploaded on the server is uploaded whatever the phone remembers, and failed waits for Try again (A3)", () => {
    const tiles = tilesOf([server("a", PHOTO_STATE.UPLOADED, "https://x/a.jpg"), server("b", PHOTO_STATE.FAILED), server("c", PHOTO_STATE.WAITING)], [local("a", TILE.UPLOADING), local("c", TILE.UPLOADING)]);
    expect(tiles.map((t) => t.state)).toEqual([TILE.UPLOADED, TILE.FAILED, TILE.UPLOADING]);
    expect(tiles[0]!.stored).toBe("https://x/a.jpg");
  });

  it("photos picked and not yet registered follow the server's, in order (A3)", () => {
    const tiles = tilesOf([server("a", PHOTO_STATE.UPLOADED)], [local("n1", TILE.PICKED), local("n2", TILE.PICKED)]);
    expect(tiles.map((t) => t.clientKey)).toEqual(["a", "n1", "n2"]);
    expect(tiles[1]!.state).toBe(TILE.PICKED);
  });
});

describe("the header words (D13)", () => {
  it("names the month after this one in India, where a limit lifts on the 1st", () => {
    expect(nextMonthName(new Date("2026-12-20T10:00:00Z"))).toBe("January");
    // 19:00 UTC on 31 Dec is already 1 January in India.
    expect(nextMonthName(new Date("2026-12-31T19:00:00Z"))).toBe("February");
  });

  it("words each pause in the deck's reasons and each failure by kind (B2, B3)", () => {
    const now = new Date("2026-12-20T10:00:00Z");
    expect(pauseReasonWords("SHOP_DAY", now)).toBe("today's 50 are used — more from midnight");
    expect(pauseReasonWords("SHOP_MONEY", now)).toBe("this month's suggestions are used — more from 1 January");
    expect(pauseReasonWords("PLATFORM_OFF", now)).toBe("they aren't available right now");
    expect(sortFailureOf(null)).toBeNull();
    expect(sortFailureOf("SERVICE")).toEqual({ kind: "failed" });
    expect(sortFailureOf("FEATURE_OFF")).toEqual({ kind: "off" });
    expect(sortFailureOf("PAUSED:SHOP_MONEY", now)).toEqual({ kind: "paused", reason: "this month's suggestions are used — more from 1 January" });
  });

  it("words an age for 'Waiting to start' (B2)", () => {
    expect(ageWords(30_000)).toBe("under a minute");
    expect(ageWords(3 * 60_000)).toBe("3 minutes");
    expect(ageWords(61 * 60_000)).toBe("1 hour");
  });
});

describe("moving, joining and removing show before Make drafts (spec A4)", () => {
  const kurta = group("kurta", ["k1", "k2", "k3"], { familyKey: "f", colours: { k1: "Green", k2: "Blue", k3: "Maroon" } });
  const bag = group("bag", ["b1"]);
  const unsure = group("u", ["u1", "u2"], { notSure: true });

  it("moves a photo from Not sure into a group, and the group count follows (A4)", () => {
    const next = movePhotos([kurta, bag, unsure], ["u1"], { to: "group", key: "bag" });
    expect(next.find((g) => g.key === "bag")!.photoAssetIds).toEqual(["b1", "u1"]);
    expect(next.find((g) => g.key === "u")!.photoAssetIds).toEqual(["u2"]);
  });

  it("moving the last photo out of a group removes the group, and moving to a new product makes one (A4)", () => {
    const next = movePhotos([kurta, bag, unsure], ["b1"], { to: "new" }, "fresh");
    expect(next.map((g) => g.key)).toEqual(["kurta", "fresh", "u"]);
    const sole = movePhotos([bag], ["b1"], { to: "notSure" }, "ns");
    expect(sole.map((g) => [g.key, g.notSure])).toEqual([["ns", true]]);
  });

  it("joins two groups into one product and keeps Not sure last (A4)", () => {
    const next = joinGroups([kurta, unsure, bag], "bag", "kurta");
    expect(next.map((g) => g.key)).toEqual(["bag", "u"]);
    expect(next[0]!.photoAssetIds).toEqual(["b1", "k1", "k2", "k3"]);
    expect(productsOf(next)).toBe(1);
    // A plain product joined with a family's photos is not a family: its colours are dropped with the key.
    expect(next[0]).toMatchObject({ familyKey: null, colours: {} });
  });

  it("two colours of one family stay a family when joined (A4)", () => {
    const green = group("g", ["k1"], { familyKey: "f", colours: { k1: "Green" } });
    const blue = group("b", ["k2"], { familyKey: "f", colours: { k2: "Blue" } });
    const next = joinGroups([green, blue], "g", "b");
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ familyKey: "f", colours: { k1: "Green", k2: "Blue" } });
    expect(productsOf(next)).toBe(2);
  });

  it("removes a photo and a group, dropping a group left empty (A4)", () => {
    expect(removePhotos([bag, kurta], ["b1"]).map((g) => g.key)).toEqual(["kurta"]);
    expect(removeGroup([bag, kurta], "kurta").map((g) => g.key)).toEqual(["bag"]);
    expect(removePhotos([kurta], ["k1"])[0]!.colours).toEqual({ k2: "Blue", k3: "Maroon" });
  });

  it("splits a group into one product per photo, and 'Not the same design' ends a family (A4)", () => {
    expect(splitGroup([kurta], "kurta")).toHaveLength(3);
    const apart = notSameDesign([kurta], "kurta");
    expect(apart).toHaveLength(3);
    expect(apart.every((g) => g.familyKey === null)).toBe(true);
    expect(productsOf(apart)).toBe(3);
  });

  it("a family of three colours is three products, and Not sure makes none (A4)", () => {
    expect(productsOf([kurta, bag, unsure])).toBe(4);
  });

  it("writes the list the server takes: Not sure carries no family, empty groups are left out (A4)", () => {
    const write = toWrite([group("e", []), unsure, bag]);
    expect(write.map((g) => g.label)).toEqual(["bag", "u"]);
    expect(write[1]).toMatchObject({ notSure: true, familyKey: null, colours: {} });
  });

  it("starts from the batch's groups as the server sent them (A4)", () => {
    const dto: BatchGroupDTO = {
      id: "g1", position: 0, label: "Kurta", notSure: false, familyKey: null, colours: {}, photoAssetIds: ["x"], productId: null,
      suggestion: "WAITING", suggestionReason: null, suggestionQueuedAt: null, suggestionStartedAt: null,
    };
    expect(fromBatch([dto])).toEqual([{ key: "g1", label: "Kurta", notSure: false, familyKey: null, colours: {}, photoAssetIds: ["x"] }]);
  });
});
