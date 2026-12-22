import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { DomainError } from "@server/shared/domain-error";

const run = promisify(execFile);

/** The binaries come from the machine, not npm (video-hosting trd D3); a deployment may point elsewhere. */
const FFMPEG = process.env.FFMPEG_PATH ?? "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH ?? "ffprobe";

export interface VideoProbe {
  durationMs: number;
  width: number;
  height: number;
}

/** One ffmpeg call; `timeoutMs` kills a run that hangs on a bad file, which would otherwise hold the lock for good. */
export async function runFfmpeg(args: readonly string[], options: { timeoutMs?: number } = {}): Promise<void> {
  await run(FFMPEG, [...args], options.timeoutMs ? { timeout: options.timeoutMs, killSignal: "SIGKILL" } : {});
}

export async function runFfprobe(args: readonly string[]): Promise<string> {
  // A timeout like ffmpeg's: a file that hangs the probe must not hold the lock for good.
  return (await run(FFPROBE, [...args], { timeout: 60_000, killSignal: "SIGKILL" })).stdout;
}

/** Whether the machine can transcode at all — the test suite skips where it cannot. */
export async function hasTranscoder(): Promise<boolean> {
  try {
    await run(FFMPEG, ["-version"]);
    await run(FFPROBE, ["-version"]);
    return true;
  } catch {
    return false;
  }
}

/** The binary itself is missing or cannot start: ours to fix, never a reason to blame the file (video-input D4.2). */
export const isMissingBinary = (error: unknown): boolean => {
  const e = error as { code?: unknown; syscall?: unknown } | null;
  return e?.code === "ENOENT" && typeof e.syscall === "string" && e.syscall.startsWith("spawn");
};

interface ProbeStream {
  width?: number;
  height?: number;
  /** Newer ffmpeg reports the display matrix here; older files carry a `rotate` tag instead. */
  side_data_list?: Array<{ rotation?: number }>;
  tags?: { rotate?: string };
}

/**
 * Whether the picture is turned a quarter of the way round. A phone films in landscape and writes
 * a display matrix saying "turn this"; the stream's own width and height are the untuned ones, so
 * a portrait clip reads as landscape unless this is asked.
 */
export function isQuarterTurned(stream: { side_data_list?: Array<{ rotation?: number }>; tags?: { rotate?: string } }): boolean {
  const fromMatrix = stream.side_data_list?.find((entry) => typeof entry.rotation === "number")?.rotation;
  const degrees = fromMatrix ?? Number(stream.tags?.rotate ?? 0);
  if (!Number.isFinite(degrees)) return false;
  return Math.abs(((degrees % 360) + 360) % 360 - 90) < 1 || Math.abs(((degrees % 360) + 360) % 360 - 270) < 1;
}

export async function probeVideo(path: string): Promise<VideoProbe> {
  const stdout = await runFfprobe([
    "-v", "error",
    "-select_streams", "v:0",
    "-show_entries", "stream=width,height:stream_side_data=rotation:stream_tags=rotate:format=duration",
    "-of", "json",
    path,
  ]);
  const parsed = JSON.parse(stdout) as { streams?: ProbeStream[]; format?: { duration?: string } };
  const stream = parsed.streams?.[0];
  const seconds = Number(parsed.format?.duration);
  if (!stream?.width || !stream.height || !Number.isFinite(seconds)) {
    throw new DomainError("This file has no video we can read");
  }
  // Reported as the picture will be shown, which is what every later number is measured against:
  // the renditions that fit, the poster's shape, and what the library says the video is.
  const turned = isQuarterTurned(stream);
  return {
    durationMs: Math.round(seconds * 1000),
    width: turned ? stream.height : stream.width,
    height: turned ? stream.width : stream.height,
  };
}

/** Whether a clip is longer than `maxDurationMs`; each caller words its own refusal (video-input D11). */
export const overDuration = (probe: VideoProbe, maxDurationMs: number): boolean => probe.durationMs > maxDurationMs;

let busy: Promise<unknown> = Promise.resolve();

/**
 * One ffmpeg job at a time on the worker (video-hosting trd D3, video-input D11): the free machine has the CPU for one, and two
 * at once finish later than one after the other. A transcode and a reading copy share it. Other job types are not held by this.
 */
export function withFfmpegLock<T>(work: () => Promise<T>): Promise<T> {
  const next = busy.then(work, work);
  busy = next.catch(() => undefined);
  return next;
}
