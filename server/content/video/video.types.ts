import { createHash } from "node:crypto";
import type { SuggestionField, SuggestionFill } from "@server/catalog/suggestion-marks.types";
import type { HeardNumber } from "@server/content/voice/voice.types";
import type { VideoFailure, VideoReadState, VideoSeen } from "./video.constants";

/**
 * A video read's shapes, keys and the price of its reservation (video-input trd D1, D3, D8). The recording is never a media
 * asset (hld.md D12a); it lives in the private store under a random key until read, and is copied out only when shown to buyers.
 */

export * from "./video.constants";

/** The ledger's purpose for a read; the writing port gains the same value in the unit that calls the model (U2). */
export const VIDEO_READ_PURPOSE = "video_read";

/**
 * What a read can cost at most, for the reservation made before any video exists (D8, trd First check): 90 seconds at 70 tokens a
 * frame and 32 a second of audio, at most six photos at the medium setting, a 1,000-token prompt and 4,096 tokens out.
 */
export const VIDEO_FRAME_TOKENS_PER_SECOND = 70;
export const VIDEO_AUDIO_TOKENS_PER_SECOND = 32;
export const VIDEO_PHOTO_TOKENS = 6 * 560;
export const VIDEO_PROMPT_TOKENS = 1_000;
export const VIDEO_MAX_OUTPUT_TOKENS = 4_096;
/** The model a read is reserved at; the job's port call names it again. */
export const VIDEO_MODEL_ID = "gemini-3.8-flash";
/** The reservation's prompt version, recorded on the ledger row. */
export const VIDEO_PROMPT_VERSION = "video_read.v1";

/** Where a read's video lives in the private store: a random key, never a product id (D3). */
export const videoKeyFor = (readId: string) => `video/${readId}`;
/** Where a read's frame lives (D4.6). */
export const frameKeyFor = (readId: string, n: number) => `frames/${readId}/${n}.jpg`;

/** The ledger's subject for a read: a read is paid once per attempt, never a product (D8). */
export const videoSubjectKey = (readId: string) => `video:${readId}`;

/**
 * The read's own idempotency key: its id and object key, never the video, because the reservation is made at create, before any
 * video exists (D4). A redelivered job finds this row settled and replays it; Try again is a new attempt.
 */
export function videoIdempotencyKey(readId: string, attempt: number): string {
  const inputs = createHash("sha256").update(JSON.stringify([readId, videoKeyFor(readId)])).digest("hex").slice(0, 32);
  return `${videoSubjectKey(readId)}:${VIDEO_READ_PURPOSE}:${attempt}:${inputs}`;
}

/** A moment the model named and the caption of what it shows (D4.4). */
export interface VideoFrame {
  n: number;
  atMs: number;
  caption: string;
}

/** What the device may know of a read; the words and frames only once it is `DONE`, unused and unexpired (D5). */
export interface VideoReadDTO {
  id: string;
  productId: string;
  state: VideoReadState;
  failure: VideoFailure | null;
  attempt: number;
  showToBuyers: boolean;
  seen: VideoSeen | null;
  text: string | null;
  numbers: HeardNumber[];
  partial: boolean;
  contactHeard: boolean;
  /** Each with a link good for five minutes. */
  frames: Array<VideoFrame & { url: string }>;
  expiresAt: string | null;
  used: boolean;
  /** `DONE` and past its seven days: the words and frames are gone (ux.md D5 Stale). */
  expired: boolean;
}

export interface VideoUploadDTO {
  readId: string;
  state: VideoReadState;
  /** Send the video in parts of exactly this size, the last one shorter. */
  partBytes: number;
  partCount: number;
  maxBytes: number;
}

export interface VideoPartLinksDTO {
  /** A link per part asked for, good for ten minutes. */
  links: Array<{ partNumber: number; url: string }>;
  /** What the store already holds, so the device sends only the rest. */
  received: Array<{ partNumber: number; size: number }>;
  /** The upload was started again (the bucket's one-day rule had aborted it): nothing was received. */
  restarted: boolean;
}

export interface VideoCancelDTO {
  /** False when a racing `uploaded` won: the read goes on and is already paid for (D3). */
  cancelled: boolean;
  state: VideoReadState | null;
}

/** A hash of the words as read, so `use` can tell whether the shop corrected them (D6). Trimmed: a stray space is not a correction. */
export const wordsHashOf = (text: string): string => createHash("sha256").update(text.trim()).digest("hex");

/** What `use` did with the read's own suggestion (D6, Q13). */
export const VIDEO_SUGGESTION_MODE = {
  /** Nothing changed since the upload: the stored suggestion was applied to a draft's empty fields, with no call. */
  APPLIED: "applied",
  /** As above, on a product on sale: nothing is applied (ai-listing-assist Q30), the form is offered it. */
  OFFERED: "offered",
  /** Words, notes or photos changed: the device asks for a new suggestion, naming this read. */
  WRITE_AGAIN: "write_again",
  /** A photo the read saw has been removed: its suggestion is not used, and the device offers "Write it again?" (Q13, ai-listing-assist Q34). */
  PHOTOS_CHANGED: "photos_changed",
  /** The read had no suggestion to give. */
  NONE: "none",
} as const;
export type VideoSuggestionMode = (typeof VIDEO_SUGGESTION_MODE)[keyof typeof VIDEO_SUGGESTION_MODE];

/** `POST …/use`: what was added to the product and what became of the suggestion (D6, D7). */
export interface VideoUseDTO {
  readId: string;
  onSale: boolean;
  /** The draft's version once the frames joined its gallery; null when nothing moved it. The device adopts it before its next autosave. */
  version: number | null;
  /** The ticked frames as library photographs: added to a draft's gallery, or, on a product on sale, for the form to add and Save. */
  frames: Array<{ assetId: string; ref: string }>;
  /** Ticked frames not taken because the gallery was full: the product's photo limit (D6). */
  framesLeftOut: number;
  /** The video shown to buyers, once the job has copied it: on a product on sale for the form to add; a draft's gallery already holds it. */
  shown: { assetId: string; ref: string } | null;
  suggestion: { mode: VideoSuggestionMode; writingId: string | null; offers: SuggestionFill; applied: SuggestionField[] };
}

/** `POST …/retry`: the new attempt, or where the upload must start again (D8). The same shape as the create's answer. */
export type VideoRetryDTO = VideoUploadDTO;
