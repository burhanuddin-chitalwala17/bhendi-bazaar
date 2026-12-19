import { createHash } from "node:crypto";

/**
 * A spoken note's closed sets, limits and shapes (voice-input trd D2, D3). The device's types and the server's are these:
 * the recording is a note and never a media asset (hld.md D12), and its words are plain text once delivered.
 */

export const VOICE_BOX = { NOTES: "NOTES", CHAT: "CHAT", ANSWER: "ANSWER" } as const;
export type VoiceBox = (typeof VOICE_BOX)[keyof typeof VOICE_BOX];

/** What a phone's recorder produces: WebM (Android's Chrome, Safari from 18.4), MP4 (older Safari) and Ogg. */
export const VOICE_MIME = { WEBM: "audio/webm", MP4: "audio/mp4", OGG: "audio/ogg" } as const;
export type VoiceMime = (typeof VOICE_MIME)[keyof typeof VOICE_MIME];
export const VOICE_MIMES = Object.values(VOICE_MIME);

export const VOICE_STATE = {
  WAITING_UPLOAD: "WAITING_UPLOAD",
  QUEUED: "QUEUED",
  WRITING: "WRITING",
  DONE: "DONE",
  FAILED_PASSING: "FAILED_PASSING",
  FAILED_FINAL: "FAILED_FINAL",
  REFUSED: "REFUSED",
} as const;
export type VoiceState = (typeof VOICE_STATE)[keyof typeof VOICE_STATE];

export const VOICE_FAILURE = {
  NOTHING_HEARD: "NOTHING_HEARD",
  TOO_NOISY: "TOO_NOISY",
  UNAVAILABLE: "UNAVAILABLE",
  LIMIT: "LIMIT",
  TOO_LARGE: "TOO_LARGE",
} as const;
export type VoiceFailure = (typeof VOICE_FAILURE)[keyof typeof VOICE_FAILURE];

/** Two minutes (Q1) and 3 MB: a two-minute note is far under it, so a larger object is not one. */
export const VOICE_MAX_DURATION_MS = 120_000;
export const VOICE_MAX_BYTES = 3 * 1024 * 1024;
/** The link to upload a note lives ten minutes (D1); a note still waiting after that has no link left (D5). */
export const VOICE_LINK_SECONDS = 600;

/** The ledger's purpose for a note; the writing port gains the same value in the unit that calls the model. */
export const VOICE_TRANSCRIBE_PURPOSE = "voice_transcribe";

/**
 * What a note can cost at most, for the reservation made before any audio exists (D5): Gemini counts audio at 32 tokens a
 * second (trd, First check), the prompt is about 600 tokens, and the reply is capped at 2,048 tokens, thinking included.
 */
export const VOICE_AUDIO_TOKENS_PER_SECOND = 32;
export const VOICE_PROMPT_TOKENS = 600;
export const VOICE_MAX_OUTPUT_TOKENS = 2_048;
/** The standard-tier model a note is reserved at; the job's port call names it again (Q15). */
export const VOICE_MODEL_ID = "gemini-3.8-flash";
/** The reservation's prompt version, recorded on the ledger row. */
export const VOICE_PROMPT_VERSION = "voice_transcribe.v1";

/** Where a note's recording lives in the private store: a random key, never a product id (D1). */
export const voiceKeyFor = (noteId: string) => `voice/${noteId}`;

/** The ledger's subject for a note: a note is paid once, never a product (D5). */
export const voiceSubjectKey = (noteId: string) => `voice:${noteId}`;

/**
 * The note's own idempotency key: its id and object key, never the audio, because the reservation is made at create,
 * before any audio exists (D4). A redelivered job finds this row settled and replays it.
 */
export function voiceIdempotencyKey(noteId: string): string {
  const inputs = createHash("sha256").update(JSON.stringify([noteId, voiceKeyFor(noteId)])).digest("hex").slice(0, 32);
  return `${voiceSubjectKey(noteId)}:${VOICE_TRANSCRIBE_PURPOSE}:1:${inputs}`;
}

/** What the device may know of a note: its state and, on a failure, which. Never the words (D6). */
export interface VoiceNoteDTO {
  id: string;
  box: VoiceBox;
  factKey: string | null;
  state: VoiceState;
  failure: VoiceFailure | null;
}

/** A number heard in a note, as digits (listing-chat D4's shape): a set when the seller said "for 3". */
export interface HeardNumber {
  kind: "price" | "mrp" | "stock" | "weight";
  amount: string;
  unit: string | null;
  perSet: number | null;
}

export interface VoiceUploadDTO {
  noteId: string;
  /** PUT the bytes here with exactly this content type. */
  uploadUrl: string;
  contentType: VoiceMime;
  expiresInSeconds: number;
  maxBytes: number;
}

/** The words, once, to the device that asks first (D6). `delivered` is false for the one that loses the race. */
export interface VoiceDeliveryDTO {
  delivered: boolean;
  text: string | null;
  numbers: HeardNumber[];
  partial: boolean;
  contactHeard: boolean;
}

export const VOICE_REFUSAL = { FEATURE_OFF: "FEATURE_OFF", PAUSED: "PAUSED", UNAVAILABLE: "UNAVAILABLE" } as const;
export type VoiceRefusal = (typeof VOICE_REFUSAL)[keyof typeof VOICE_REFUSAL];
/** Where a refusal's code travels under `details`, as the assistant's does. */
export const VOICE_REASON_PATH = "reason";
