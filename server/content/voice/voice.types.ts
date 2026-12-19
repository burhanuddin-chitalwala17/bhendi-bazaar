import { createHash } from "node:crypto";
import type { VoiceBox, VoiceFailure, VoiceMime, VoiceState } from "./voice.constants";

/**
 * A spoken note's closed sets, limits and shapes (voice-input trd D2, D3). The device's types and the server's are these:
 * the recording is a note and never a media asset (hld.md D12), and its words are plain text once delivered.
 */

export * from "./voice.constants";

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

/** A number heard in a note, as digits (listing-chat D4's shape): a set when the shop said "for 3". */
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
