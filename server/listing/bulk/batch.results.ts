import type { Prisma } from "@prisma/client";
import type { BatchState } from "./batch.types";

/** What each of the batch repository's commands answers (bulk-photo-drop D1 to D5); kept apart so the repository stays under its size cap. */
export type RegisterResult = { kind: "ok"; total: number } | { kind: "notFound" } | { kind: "notOpen" } | { kind: "tooMany" };
export type ReportResult = { kind: "ok" } | { kind: "notFound" } | { kind: "notOpen" } | { kind: "noPhoto" };
export type SortRequestResult =
  | { kind: "ok"; state: BatchState; version: number }
  | { kind: "notFound" } | { kind: "notOpen" } | { kind: "stillUploading" } | { kind: "noPhotos" } | { kind: "noMoreTries" } | { kind: "cannotSort" };
export type SortMyselfResult =
  | { kind: "ok"; state: BatchState; version: number }
  | { kind: "notFound" } | { kind: "notOpen" } | { kind: "stillUploading" } | { kind: "noPhotos" } | { kind: "cannotSort" };
export type GroupRow = Prisma.ListingBatchGroupGetPayload<Record<string, never>>;
export type GroupsResult =
  | { kind: "ok"; state: BatchState; version: number; groups: GroupRow[] }
  | { kind: "notFound" } | { kind: "notOpen" } | { kind: "notGrouped" } | { kind: "made" } | { kind: "changed" } | { kind: "refused"; message: string };
export interface SortClaim {
  /** `sortAttempts` as the request left it: the call's attempt, which only a request raises (D3). */
  attempt: number;
  assetIds: string[];
}
export type MakeRequestResult =
  | { kind: "ok"; state: BatchState; version: number }
  | { kind: "notFound" } | { kind: "notOpen" } | { kind: "notGrouped" } | { kind: "nothingToMake" } | { kind: "tooMany" };
/** What a draft made for a group hands back to be recorded with it. */
export interface MadeDraft {
  productId: string;
  familyId: string | null;
}
export type RetryClaim = { kind: "ok"; productId: string; attempt: number } | { kind: "notFound" } | { kind: "cannotRetry" };
export type CloseResult = { kind: "notFound" } | { kind: "closed"; state: BatchState; changed: boolean } | { kind: "requested" };

