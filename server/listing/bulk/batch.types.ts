import type { PutOnSaleChannelsDTO, SaleItem } from "@server/catalog/product-draft.types";
import type { BatchProductSummary } from "@server/catalog/product-batch.types";
import type { Channel } from "@server/shared/channels";
import type { AnswerKind, Unit } from "../listing-facts";
import type { MEASURE_ANSWER, ListingQuestion } from "../listing-questions.types";

/** A batch's states, declared once (bulk-photo-drop D1). The strings are the database enum's. */
export const BATCH_STATE = {
  UPLOADING: "UPLOADING",
  SORTING: "SORTING",
  GROUPED: "GROUPED",
  MAKING: "MAKING",
  QUEUE: "QUEUE",
  FINISHED: "FINISHED",
  CLOSED: "CLOSED",
} as const;
export type BatchState = (typeof BATCH_STATE)[keyof typeof BATCH_STATE];

/** Where a batch may go from each state. A command moves a batch only along these, and only from the state it read. */
const NEXT_STATES: Record<BatchState, readonly BatchState[]> = {
  UPLOADING: ["SORTING", "GROUPED", "CLOSED"],
  SORTING: ["GROUPED", "CLOSED"],
  GROUPED: ["SORTING", "MAKING", "CLOSED"],
  // MAKING is closed only after every group is made (D10), by the make job, back to the queue first.
  MAKING: ["QUEUE", "GROUPED"],
  QUEUE: ["FINISHED", "CLOSED"],
  FINISHED: [],
  CLOSED: [],
};
export const canMove = (from: BatchState, to: BatchState): boolean => NEXT_STATES[from].includes(to);

export const PHOTO_STATE = { WAITING: "WAITING", UPLOADED: "UPLOADED", FAILED: "FAILED" } as const;
export type PhotoState = (typeof PHOTO_STATE)[keyof typeof PHOTO_STATE];

export const GROUP_SUGGESTION = { WAITING: "WAITING", WRITING: "WRITING", DONE: "DONE", FAILED: "FAILED", NONE: "NONE" } as const;
export type GroupSuggestionState = (typeof GROUP_SUGGESTION)[keyof typeof GROUP_SUGGESTION];

/** R1 and R3: a batch holds at most this many photos and makes at most this many products. */
export const BATCH_PHOTO_MAX = 50;
export const BATCH_GROUP_MAX = 20;

/** "Try sorting again" is one more call, allowed once: the first sort and one retry (bulk-photo-drop D3). */
export const SORT_ATTEMPTS_MAX = 2;

/** Why a sort ended in one group, kept on the batch for B2 and B3 to word (D3). A pause carries the guard's reason after the colon. */
export const SORT_FAILURE = {
  FEATURE_OFF: "FEATURE_OFF",
  SERVICE: "SERVICE",
  UNUSABLE: "UNUSABLE",
  EXHAUSTED: "EXHAUSTED",
  PAUSED: "PAUSED",
} as const;
export const pausedBecause = (reason: string) => `${SORT_FAILURE.PAUSED}:${reason}`;

/** One proposed product as it is written: the photos are asset ids, and `colours` maps an asset id to a colour name. */
export interface GroupWrite {
  label: string;
  notSure: boolean;
  familyKey: string | null;
  colours: Record<string, string>;
  photoAssetIds: string[];
}

/** Why a draft has no suggestion beyond the limits' own codes (`ASSIST_REFUSAL`), kept on the group for the queue to word (D5). */
export const NONE_REASON = { NO_PHOTO: "NO_PHOTO", REMOVED: "REMOVED" } as const;

/** What a sort-related command answers: where the batch is now. */
export interface BatchVersionDTO {
  state: BatchState;
  version: number;
}

/** ux.md B1: the refusals a batch command carries. */
export const BATCH_MESSAGE = {
  NOT_FOUND: "This batch was not found.",
  TOO_MANY_PHOTOS: "A batch holds up to 50 photos. Add the rest in your next batch.",
  NOT_TAKING_PHOTOS: "This batch is no longer taking photos.",
  PHOTO_NOT_FOUND: "That photo is not in this batch.",
  UNKNOWN_ASSET: "That photo was not found in your library.",
  CHANGED: "You have a batch open — finish or close it to start another.",
  STILL_UPLOADING: "Your photos are still uploading.",
  NO_PHOTOS: "There are no uploaded photos to sort.",
  CANNOT_SORT: "This batch cannot be sorted now.",
  NO_MORE_TRIES: "Sorting was tried twice. Sort them yourself below.",
  NOT_GROUPED: "Groups can be changed only before the drafts are made.",
  GROUPS_MADE: "The drafts are made, so the groups are fixed. Change a photo in the product's own form.",
  GROUPS_CHANGED: "These groups changed on another device. Reload to see them.",
  TOO_MANY_PRODUCTS: "A batch makes up to 20 products. Join some groups, or remove some for your next batch.",
  PHOTO_NOT_IN_BATCH: "One of those photos is not in this batch.",
  PHOTO_TWICE: "A photo can be in only one group.",
  ONE_NOT_SURE: "There is only one Not sure group.",
  NOTHING_TO_MAKE: "There are no products to make. Put a photo in a group first.",
  CANNOT_MAKE: "Drafts can be made only from groups you have checked.",
  NO_SUCH_GROUP: "That product is not in this batch.",
  CANNOT_RETRY: "That suggestion cannot be asked for again now.",
  NOT_IN_QUEUE: "Answers can be applied once the drafts are being made.",
  TOO_MANY_SELECTED: "Choose up to 20 products.",
  PRODUCT_TWICE: "A product can be chosen once.",
  CANNOT_READ: "That question is answered by picking from its list.",
  READ_PAUSED: "Suggestions are paused, so we can't read typed answers right now — pick one of these.",
  READ_FAILED: "Couldn't read that just now. Try again.",
  NO_UNDO: "There is nothing to undo.",
  NO_LOCATION: "Add a place your stock is kept first.",
  CHOOSE_LOCATION: "Choose where the stock is kept.",
} as const;

/** What a create answers: the open batch, new or already there (A11). */
export interface BatchStartDTO {
  id: string;
  state: BatchState;
  version: number;
  startedAt: Date;
  /** False when the shop already had a batch open and this is it. */
  created: boolean;
}

export interface BatchPhotoDTO {
  clientKey: string;
  state: PhotoState;
  assetId: string | null;
  /** The photograph's stored URL, read while the photos are being uploaded, sorted or checked (B1, B3); null otherwise. */
  ref: string | null;
}

/** One proposed product, as the groups screen and the queue read it. */
export interface BatchGroupDTO {
  id: string;
  position: number;
  label: string;
  notSure: boolean;
  familyKey: string | null;
  colours: Record<string, string>;
  photoAssetIds: string[];
  productId: string | null;
  suggestion: GroupSuggestionState;
  suggestionReason: string | null;
  suggestionQueuedAt: Date | null;
  suggestionStartedAt: Date | null;
}

/** What one queue row says (ux.md B4), computed from its group and its product by `rowState`. */
export const ROW_STATE = {
  /** The group has no draft yet. */
  UNMADE: "unmade",
  /** Its draft was removed; the batch keeps the record. */
  REMOVED: "removed",
  ON_SALE: "onSale",
  WAITING: "waiting",
  WRITING: "writing",
  NEEDS: "needs",
  READY: "ready",
} as const;
export type RowState = (typeof ROW_STATE)[keyof typeof ROW_STATE];

/** A question on one product's own row: the card carries the permitted answers once, so the row does not repeat them (A9). */
export type RowQuestionDTO = Omit<ListingQuestion, "options" | "step">;

export interface BatchRowDTO {
  group: BatchGroupDTO;
  /** Null until the draft is made, and after it was removed. */
  product: BatchProductSummary | null;
  state: RowState;
  /** What the minimum still lacks, in Q12's order; empty unless `state` is `needs`. */
  missing: SaleItem[];
  /** The product's own open questions, ranked as readiness ranks them; empty until it is a draft being asked (D7). */
  questions: RowQuestionDTO[];
}

/** The most cards the queue shows before "More questions" (D7). */
export const CARDS_SHOWN = 3;
/** A selection is at most a batch's products (D8, D9). */
export const SELECTION_MAX = 20;

/** One product a card asks, with the version a write to it is compared against (D7). */
export interface BatchAskedProductDTO {
  productId: string;
  name: string | null;
  version: number;
}

/** A question asked of two or more products with the same permitted answers: asked once (R7, D7). */
export interface BatchQuestionCardDTO {
  key: string;
  label: string;
  answer: AnswerKind | typeof MEASURE_ANSWER;
  unit: Unit | null;
  options: Array<{ key: string; label: string }>;
  askedBy: Channel[];
  products: BatchAskedProductDTO[];
}

/** The four numbers a selection can be given once (R8, D8). MRP is never asked, so it has no card; it is only set. */
export const VALUE_FIELD = { PRICE: "price", MRP: "mrp", STOCK: "stock", WEIGHT: "weight" } as const;
export type ValueField = (typeof VALUE_FIELD)[keyof typeof VALUE_FIELD];

/** Price, stock or packed weight asked of two or more products that still lack it (B6). `familyKey` is the default tick. */
export interface BatchValueCardDTO {
  field: Exclude<ValueField, "mrp">;
  products: Array<BatchAskedProductDTO & { familyKey: string | null }>;
}

/** The last "Apply to these" of the batch, while it can still be undone (D7, Q10). */
export interface BatchLastApplyDTO {
  id: string;
  factKey: string;
  answer: unknown;
  changed: number;
  createdAt: Date;
}

/** Why one product was not written to, in the words the device picks by (B5 Refused, B6 Partial, B7 Refused). */
export const PRODUCT_REFUSAL = {
  CHANGED: "changed",
  GONE: "gone",
  NOT_ASKED: "notAsked",
  INVALID: "invalid",
  ERROR: "error",
} as const;
export type ProductRefusal = (typeof PRODUCT_REFUSAL)[keyof typeof PRODUCT_REFUSAL];

/** One product's outcome of a write: its new version to adopt, or why it was left as it was. */
export type ProductOutcomeDTO =
  | { productId: string; name: string | null; status: "applied"; version: number }
  | { productId: string; name: string | null; status: "refused"; reason: ProductRefusal };

export interface BatchAnswerResult {
  /** The record Undo names; null when no product changed. */
  answerId: string | null;
  applied: number;
  products: ProductOutcomeDTO[];
  /** The batch's version after the record, for the next `since`. */
  version: number;
}

export interface BatchSkipResult {
  version: number;
}

export interface BatchUndoResult {
  answerId: string;
  undone: number;
  products: ProductOutcomeDTO[];
  version: number;
}

/** The permitted answer a typed "Other" names, or null when it fits none or more than one (D7). */
export interface BatchReadResult {
  match: { key: string; label: string } | null;
}

export type ValuesResult =
  | { status: "unusual"; field: ValueField; category: string | null }
  | { status: "done"; field: ValueField; applied: number; products: ProductOutcomeDTO[]; version: number };

/** The statuses a product's Put on sale outcome carries, for a screen to compare by constant. */
export const SALE_STATUS = { ON_SALE: "onSale", MISSING: "missing", FAILED: "failed" } as const;

/** One product's Put on sale (D9, Q16): on sale, short of the minimum with what it lacks, or failed on its own. */
export type SaleOutcomeDTO =
  | { productId: string; name: string | null; status: "onSale"; version: number; channels?: PutOnSaleChannelsDTO }
  | { productId: string; name: string | null; status: "missing"; missing: SaleItem[]; reason?: string }
  | { productId: string; name: string | null; status: "failed"; reason: ProductRefusal };

export interface SelectionSaleResult {
  onSale: number;
  missing: number;
  failed: number;
  products: SaleOutcomeDTO[];
  /** Nothing is left to do in the batch: it is `FINISHED` (D1). */
  finished: boolean;
  state: BatchState;
  version: number;
  /** The marketplaces could not be read just now, so none was started; the sales stand (sale-preview D5, hld D2). */
  channelsFailed?: true;
}

/** The queue's summary line, counted from the same rows (A5). */
export interface BatchSummaryDTO {
  products: number;
  ready: number;
  needs: number;
  writing: number;
  onSale: number;
}

export interface ListingBatchDTO {
  id: string;
  state: BatchState;
  /** The device sends this back as `since` to ask whether anything changed. */
  version: number;
  startedAt: Date;
  photosPicked: number;
  photos: BatchPhotoDTO[];
  sort: { requestedAt: Date | null; startedAt: Date | null; failedReason: string | null; attempts: number };
  rows: BatchRowDTO[];
  summary: BatchSummaryDTO;
  /** Questions asked of several products, ranked; the device shows `CARDS_SHOWN` (D7). */
  questionCards: BatchQuestionCardDTO[];
  valueCards: BatchValueCardDTO[];
  lastApply: BatchLastApplyDTO | null;
  /** Every group's product is on sale or removed. Reported, never written by the read (D1). */
  finished: boolean;
  closeRequested: boolean;
}

/** `GET current`: no open batch, nothing changed since `since`, or the batch in full (D6). */
export type BatchCurrentDTO = { batch: null } | { unchanged: true; version: number } | { batch: ListingBatchDTO };

/** B9's line for the Drafts list and home: a light projection (D13). */
export interface BatchLineDTO {
  batchId: string;
  state: BatchState;
  startedAt: Date;
  /** Products still to finish; null before drafts exist. */
  toFinish: number | null;
  sortFailed: boolean;
}

/** R14: which batch a draft came from. */
export interface BatchOfDTO {
  batchId: string;
  startedAt: Date;
  open: boolean;
}

export interface BatchCloseDTO {
  state: BatchState;
  /** The batch is closed now. */
  closed: boolean;
  /** A batch being made closes once every draft is made (D10). */
  closeRequested: boolean;
}

export interface BatchPhotoInput {
  clientKey: string;
  contentHash?: string;
}

export type BatchPhotoReport =
  | { state: typeof PHOTO_STATE.UPLOADED; assetId: string }
  | { state: typeof PHOTO_STATE.FAILED }
  | { state: typeof PHOTO_STATE.WAITING };
