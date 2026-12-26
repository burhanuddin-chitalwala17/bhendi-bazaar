import { VIDEO_CONTENT_TYPES, VIDEO_LIMITS, type VideoContentType } from "@server/catalog/video";

/** What the phone can tell of a picked video before anything leaves it (video-input D2): type, size, then length. */
export const VIDEO_PROBLEM = { NOT_VIDEO: "not_video", TOO_BIG: "too_big", TOO_LONG: "too_long" } as const;
export type VideoProblem = (typeof VIDEO_PROBLEM)[keyof typeof VIDEO_PROBLEM];

const MB = 1024 * 1024;
const EXTENSION_TYPES: Record<string, VideoContentType> = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

/** What the store will be told the file is: its own type, or the one its name says (some phones send none). Null when no allowed type fits. */
export function mimeOf(file: { type: string; name: string }): VideoContentType | null {
  const own = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  if ((VIDEO_CONTENT_TYPES as readonly string[]).includes(own)) return own as VideoContentType;
  return EXTENSION_TYPES[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

/** The checks that need no length: it is a video, and under 200 MB. */
export function checkFile(file: { type: string; name: string; size: number }): VideoProblem | null {
  if (mimeOf(file) === null) return VIDEO_PROBLEM.NOT_VIDEO;
  return file.size > VIDEO_LIMITS.maxUploadBytes ? VIDEO_PROBLEM.TOO_BIG : null;
}

/** The length rounds up, so 90.4 s is 1:31 and refused (ux.md D2 Terminal). */
export const secondsUp = (ms: number) => Math.ceil(ms / 1000);

export function checkLength(durationMs: number): VideoProblem | null {
  return secondsUp(durationMs) > VIDEO_LIMITS.maxDurationMs / 1000 ? VIDEO_PROBLEM.TOO_LONG : null;
}

/** "0:42", "1:31". */
export function clockOf(durationMs: number): string {
  const seconds = secondsUp(durationMs);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export const megabytesOf = (bytes: number) => Math.max(1, Math.round(bytes / MB));

/** What the phone makes of a video: H.264 at about 2 Mbit/s with 96 kbit/s sound (D2). */
export const SHRINK = { videoBps: 2_000_000, audioBps: 96_000, shortSide: 720, /** A conversion that has not finished by then is given up, and the file goes as picked. */ giveUpMs: 5 * 60_000 } as const;

/** "About {n} MB": the length times that rate, never more than the file itself; the file's own size where it cannot be made smaller. */
export function estimateMb(durationMs: number, fileBytes: number, canShrink: boolean): number {
  if (!canShrink) return megabytesOf(fileBytes);
  const estimate = ((SHRINK.videoBps + SHRINK.audioBps) * (secondsUp(durationMs))) / 8;
  return megabytesOf(Math.min(estimate, fileBytes));
}

/** "About {n} min left" once the rate is known and it is a minute or more. */
export function minutesLeft(remainingBytes: number, bytesPerSecond: number): number | null {
  if (bytesPerSecond <= 0) return null;
  const minutes = Math.ceil(remainingBytes / bytesPerSecond / 60);
  return minutes >= 1 && remainingBytes / bytesPerSecond >= 60 ? minutes : null;
}

/** Whether this browser can hand a picked file on: a preview link and slices of it. */
export function canAddVideo(): boolean {
  return typeof URL !== "undefined" && typeof URL.createObjectURL === "function" && typeof Blob !== "undefined" && typeof Blob.prototype.slice === "function";
}

/** The picked video's length, from its own metadata; rejects when the phone cannot open it. */
export function readDurationMs(file: File, timeoutMs = 15_000): Promise<number> {
  return new Promise((resolve, reject) => {
    const element = document.createElement("video");
    const url = URL.createObjectURL(file);
    const end = () => {
      clearTimeout(timer);
      element.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
    const timer = setTimeout(() => (end(), reject(new Error("timeout"))), timeoutMs);
    element.preload = "metadata";
    element.onloadedmetadata = () => {
      const seconds = element.duration;
      end();
      if (Number.isFinite(seconds) && seconds > 0) resolve(Math.round(seconds * 1000));
      else reject(new Error("no length"));
    };
    element.onerror = () => (end(), reject(new Error("unreadable")));
    element.src = url;
  });
}
