/** bulk-photo-drop U1: the state machine, the queue's row states and counts (A5), and the batch bodies' parse (A2, D2). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BATCH_STATE, canMove, ROW_STATE, GROUP_SUGGESTION, type BatchRowDTO } from "@server/listing/bulk/batch.types";
import { reportsFinished, rowState, summarise, toFinish } from "@server/listing/bulk/batch-queue";
import { batchPhotosSchema, batchPhotoReportSchema, batchSinceSchema, batchCloseSchema } from "@/lib/validation/schemas/listing-batch.schema";

const product = (over: Partial<{ onSale: boolean; missing: string[] }> = {}) =>
  ({ id: "p", name: "Kurta", thumbnail: null, version: 1, onSale: false, missing: [], ...over }) as never;

describe("the batch's state machine (bulk-photo-drop D1)", () => {
  it("a finished or closed batch goes nowhere, and a batch being made is not closed directly (D10)", () => {
    expect(Object.values(BATCH_STATE).flatMap((to) => [canMove("FINISHED", to), canMove("CLOSED", to)]).some(Boolean)).toBe(false);
    expect(canMove("MAKING", "CLOSED")).toBe(false);
    expect(canMove("UPLOADING", "CLOSED")).toBe(true);
    expect(canMove("QUEUE", "FINISHED")).toBe(true);
    expect(canMove("UPLOADING", "QUEUE")).toBe(false);
  });
});

describe("a queue row's state, the summary and the finished rule (spec A5)", () => {
  const made = (suggestion: keyof typeof GROUP_SUGGESTION, p = product()) => rowState({ productId: "p", suggestion }, p);

  it("reads each row from its group and its product", () => {
    expect(rowState({ productId: null, suggestion: "WAITING" }, null)).toBe(ROW_STATE.UNMADE);
    expect(rowState({ productId: "p", suggestion: "DONE" }, null)).toBe(ROW_STATE.REMOVED);
    expect(made("DONE", product({ onSale: true }))).toBe(ROW_STATE.ON_SALE);
    expect(made("WAITING")).toBe(ROW_STATE.WAITING);
    expect(made("WRITING")).toBe(ROW_STATE.WRITING);
    expect(made("DONE", product({ missing: ["price"] }))).toBe(ROW_STATE.NEEDS);
    expect(made("DONE")).toBe(ROW_STATE.READY);
    // A failed or unsuggested draft is still a draft the seller finishes by hand (Q2).
    expect(made("FAILED", product({ missing: ["name"] }))).toBe(ROW_STATE.NEEDS);
    expect(made("NONE")).toBe(ROW_STATE.READY);
  });

  it("the summary counts equal the row states, and a removed product is not counted", () => {
    const rows = (["ready", "ready", "needs", "writing", "waiting", "onSale", "removed"] as const).map((state) => ({ state })) as Pick<BatchRowDTO, "state">[];
    expect(summarise(rows)).toEqual({ products: 6, ready: 2, needs: 1, writing: 2, onSale: 1 });
    expect(toFinish(rows)).toBe(5);
  });

  it("finished means every product on sale or removed, in the queue, with at least one row", () => {
    const rows = (...states: string[]) => states.map((state) => ({ state })) as Pick<BatchRowDTO, "state">[];
    expect(reportsFinished("QUEUE", rows("onSale", "removed"))).toBe(true);
    expect(reportsFinished("QUEUE", rows("onSale", "ready"))).toBe(false);
    expect(reportsFinished("QUEUE", rows())).toBe(false);
    expect(reportsFinished("MAKING", rows("onSale"))).toBe(false);
    expect(reportsFinished("QUEUE", rows("unmade"))).toBe(false);
  });
});

describe("the batch bodies are parsed, never cast (Invariant 4)", () => {
  const hash = "a".repeat(64);

  it("50 photos are registered at once and the 51st is refused (spec A2)", () => {
    const photos = (n: number) => Array.from({ length: n }, (_, i) => ({ clientKey: `k${i}`, contentHash: hash }));
    expect(batchPhotosSchema.safeParse({ photos: photos(50) }).success).toBe(true);
    expect(batchPhotosSchema.safeParse({ photos: photos(51) }).success).toBe(false);
    expect(batchPhotosSchema.safeParse({ photos: [] }).success).toBe(false);
  });

  it("a hash must be a SHA-256 in hex, and a server-owned field is refused, not ignored", () => {
    expect(batchPhotosSchema.safeParse({ photos: [{ clientKey: "a", contentHash: "nothex" }] }).success).toBe(false);
    expect(batchPhotosSchema.safeParse({ photos: [{ clientKey: "a", assetId: "x" }] }).success).toBe(false);
    expect(batchPhotosSchema.safeParse({ photos: [{ clientKey: "a" }], orgId: "other" }).success).toBe(false);
    expect(batchCloseSchema.safeParse({ state: "FINISHED" }).success).toBe(false);
  });

  it("an uploaded photo names its asset; a failed one names none", () => {
    expect(batchPhotoReportSchema.safeParse({ state: "UPLOADED" }).success).toBe(false);
    expect(batchPhotoReportSchema.safeParse({ state: "UPLOADED", assetId: "a1" }).success).toBe(true);
    expect(batchPhotoReportSchema.safeParse({ state: "FAILED", assetId: "a1" }).success).toBe(false);
    expect(batchPhotoReportSchema.safeParse({ state: "DONE" }).success).toBe(false);
  });

  it("`since` is a version, and anything else asks for the full read", () => {
    expect(batchSinceSchema.parse("7")).toBe(7);
    expect(batchSinceSchema.parse(undefined)).toBe(-1);
    expect(batchSinceSchema.parse("abc")).toBe(-1);
    expect(batchSinceSchema.parse("-3")).toBe(-1);
  });
});

describe("the one-open-batch rule is in the migration (D1)", () => {
  it("a partial unique index on the org, open meaning not closed and not finished", () => {
    const sql = readFileSync("prisma/migrations/20261221090000_listing_batch/migration.sql", "utf8");
    expect(sql).toMatch(/CREATE UNIQUE INDEX "ListingBatch_one_open_per_org" ON "ListingBatch"\("orgId"\) WHERE "closedAt" IS NULL AND "state" <> 'FINISHED'/);
  });
});
