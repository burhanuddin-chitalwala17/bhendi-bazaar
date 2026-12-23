import { VOICE_MIME, type VoiceMime } from "@server/content/voice/voice.constants";

/** What a recording is, once it is stopped: the bytes, the type the server is told, and its length. */
export interface Recording {
  blob: Blob;
  mime: VoiceMime;
  durationMs: number;
}

/** Why a recording ended: sent by the person, by the two-minute limit, or stopped for them with what it had (Q10). */
export const STOPPED_BY = { SEND: "send", LIMIT: "limit", INTERRUPTED: "interrupted", MIC_DROPPED: "mic_dropped" } as const;
export type StoppedBy = (typeof STOPPED_BY)[keyof typeof STOPPED_BY];

/** Why the microphone could not start. `blocked` is the person's phone refusing; `busy` another app; `unsupported` a browser or computer with none. */
export const MIC_PROBLEM = { BLOCKED: "blocked", BUSY: "busy", UNSUPPORTED: "unsupported" } as const;
export type MicProblem = (typeof MIC_PROBLEM)[keyof typeof MIC_PROBLEM];

/** WebM first (Android's Chrome, Safari from 18.4), then MP4 (older Safari), then Ogg (voice-input D3). */
const TYPES: ReadonlyArray<{ type: string; mime: VoiceMime }> = [
  { type: "audio/webm;codecs=opus", mime: VOICE_MIME.WEBM },
  { type: "audio/mp4", mime: VOICE_MIME.MP4 },
  { type: "audio/ogg;codecs=opus", mime: VOICE_MIME.OGG },
];

export function pickRecordingType(isTypeSupported: (type: string) => boolean): { type: string; mime: VoiceMime } | null {
  return TYPES.find((candidate) => isTypeSupported(candidate.type)) ?? null;
}

/** What `getUserMedia` refused with, as the person needs to hear it. */
export function problemOf(error: unknown): MicProblem {
  const name = error instanceof DOMException || (typeof error === "object" && error !== null && "name" in error) ? String((error as { name: unknown }).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return MIC_PROBLEM.BLOCKED;
  if (name === "NotReadableError" || name === "AbortError" || name === "TrackStartError") return MIC_PROBLEM.BUSY;
  return MIC_PROBLEM.UNSUPPORTED;
}

/** Past two minutes nothing is recorded (Q1); the last 15 seconds are announced. */
export const RECORD_LIMIT_MS = 120_000;
export const WARN_AT_MS = 105_000;
/** Five seconds without sound says so (ux.md V2 Empty). */
export const SILENT_AFTER_MS = 5_000;
export const SOUND_LEVEL = 0.02;

/** Which steps the blocked-microphone sheet shows (V5): Chrome's, Safari's, or the general line for any other browser. */
export const BROWSER = { CHROME: "chrome", SAFARI: "safari", OTHER: "other" } as const;
export type BrowserKind = (typeof BROWSER)[keyof typeof BROWSER];

export function browserOf(userAgent: string): BrowserKind {
  if (/CriOS|Chrome|Chromium|Edg\//.test(userAgent)) return BROWSER.CHROME;
  if (/Safari/.test(userAgent) && !/Android|Firefox|FxiOS/.test(userAgent)) return BROWSER.SAFARI;
  return BROWSER.OTHER;
}
