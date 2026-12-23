/** What the line under the photo slots says of the video (video-input ux.md D3, D4). One kind at a time. */
export const LINE = {
  NONE: "none",
  SHRINKING: "shrinking",
  UPLOADING: "uploading",
  PAUSED: "paused",
  FAILED: "failed",
  UNUSABLE: "unusable",
  REFUSED: "refused",
  WATCHING: "watching",
  COULD_NOT_READ: "could_not_read",
  READY: "ready",
} as const;
export type LineKind = (typeof LINE)[keyof typeof LINE];

export interface VideoLine {
  kind: LineKind;
  percent?: number;
  /** "About {n} min left", once the rate is known. */
  minutes?: number | null;
  /** The upload was picked up from where an earlier visit stopped it (Q8). */
  resumed?: boolean;
  /** Past 15 minutes of watching (D4 Stale). */
  slow?: boolean;
  /** The server's own words for a refusal. */
  message?: string;
}

export const NO_LINE: VideoLine = { kind: LINE.NONE };

/** The kinds Cancel is offered on: the video has not reached the server's queue (D3). Never on Watching: that read is paid for (D4). */
export const CANCELLABLE: readonly LineKind[] = [LINE.SHRINKING, LINE.UPLOADING, LINE.PAUSED, LINE.FAILED];
