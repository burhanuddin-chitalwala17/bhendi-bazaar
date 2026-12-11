/**
 * What a hosted video is allowed to be, declared once (video-hosting trd D4, ADR-0039): the
 * presign reads the size and the content types, the worker reads the duration and the renditions,
 * and the copy that names a limit reads it from here.
 */
export const VIDEO_LIMITS = {
  /** Instagram Reels' ceiling; a product clip past it is a different kind of content (spec R2). */
  maxDurationMs: 90_000,
  maxUploadBytes: 200 * 1024 * 1024,
} as const;

export const VIDEO_CONTENT_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
export type VideoContentType = (typeof VIDEO_CONTENT_TYPES)[number];

/** The one test the presign, the record and the browser share for "this upload is a video". */
export function isVideoContentType(contentType: string): contentType is VideoContentType {
  return (VIDEO_CONTENT_TYPES as readonly string[]).includes(contentType);
}

export interface VideoRendition {
  key: string;
  /** Output height; width follows the source's aspect, rounded to an even number for H.264. */
  height: number;
  videoKbps: number;
}

/** Largest first. A rendition taller than the source is skipped, but the smallest is always made. */
export const VIDEO_RENDITIONS: readonly VideoRendition[] = [
  { key: "1080p", height: 1080, videoKbps: 4500 },
  { key: "720p", height: 720, videoKbps: 2200 },
];

/** Where the poster frame is taken: past the first frame, which is often black or a hand. */
export const VIDEO_POSTER_AT_MS = 1000;

/** What the shop reads when every attempt at a transcode failed, which is ours to fix, not their file's. */
export const VIDEO_GAVE_UP_REASON = "We could not make this video playable. Remove it and upload it again.";

export const VIDEO_TRANSFORM = { RENDITION: "rendition", POSTER: "poster" } as const;

/** What every rendition is encoded as (D3): the worker writes it, the player's `<source>` declares it. */
export const VIDEO_RENDITION_MIME_TYPE = "video/mp4";

export function describeDurationLimit(): string {
  return `at most ${Math.round(VIDEO_LIMITS.maxDurationMs / 1000)} seconds`;
}

export function describeSizeLimit(): string {
  return `at most ${Math.round(VIDEO_LIMITS.maxUploadBytes / (1024 * 1024))} MB`;
}
