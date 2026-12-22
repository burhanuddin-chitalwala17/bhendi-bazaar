/**
 * A video read's closed sets and limits, with no import of Node: the phone's form reads them too (video-input D2, D3), and
 * `video.types.ts` brings `node:crypto`, which a browser bundle cannot.
 */

export const VIDEO_READ_STATE = {
  WAITING_UPLOAD: "WAITING_UPLOAD",
  QUEUED: "QUEUED",
  READING: "READING",
  DONE: "DONE",
  FAILED_PASSING: "FAILED_PASSING",
  FAILED_FINAL: "FAILED_FINAL",
} as const;
export type VideoReadState = (typeof VIDEO_READ_STATE)[keyof typeof VIDEO_READ_STATE];

export const VIDEO_FAILURE = {
  TOO_DARK: "TOO_DARK",
  NOTHING_SHOWN: "NOTHING_SHOWN",
  NOTHING_HEARD: "NOTHING_HEARD",
  UNREADABLE: "UNREADABLE",
  UNAVAILABLE: "UNAVAILABLE",
  TOO_LARGE: "TOO_LARGE",
} as const;
export type VideoFailure = (typeof VIDEO_FAILURE)[keyof typeof VIDEO_FAILURE];

/** What the model saw of the video (D4); declared with the reply that carries it. */
export const VIDEO_SEEN = { CLEAR: "CLEAR", DARK: "DARK", NOTHING_SHOWN: "NOTHING_SHOWN" } as const;
export type VideoSeen = (typeof VIDEO_SEEN)[keyof typeof VIDEO_SEEN];

/** The device sends 8 MB parts in order (D3); R2 wants every part but the last the same size. 200 MB is therefore 25 parts. */
export const VIDEO_PART_BYTES = 8 * 1024 * 1024;
export const VIDEO_MAX_PARTS = 25;
/** A reading's frames: at most four moments (D4). */
export const VIDEO_MAX_FRAMES = 4;
/** What was found waits with the product this long (Q9). */
export const VIDEO_WORDS_DAYS = 7;
export const VIDEO_ROW_DAYS = 30;
