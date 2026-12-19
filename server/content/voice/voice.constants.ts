/**
 * A spoken note's closed sets and limits, with no import of Node: the phone's form reads them too (voice-input D2, D3), and
 * `voice.types.ts` brings `node:crypto`, which a browser bundle cannot.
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
