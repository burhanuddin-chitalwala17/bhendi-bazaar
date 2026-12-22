import { join } from "node:path";
import { runFfmpeg } from "@server/shared/ffmpeg";

/**
 * The two ffmpeg steps a read needs (video-input D4.3, D4.6), on top of the shared runner. Callers hold `withFfmpegLock` around each.
 */

/** A reading copy that fits inline: 480p at about 600 kbit/s, mono sound at 48 kbit/s, under 7 MB for 90 seconds. */
export const READING_COPY_MAX_BYTES = 14 * 1024 * 1024;
/** A frame's longest side, in pixels (D4.6). */
export const FRAME_LONGEST_SIDE = 2_000;
const STEP_TIMEOUT_MS = 4 * 60_000;

/** Make the small copy the model reads. Sound is optional: a clip without any makes a copy without any. */
export async function makeReadingCopy(sourcePath: string, outDir: string): Promise<string> {
  const path = join(outDir, "reading.mp4");
  await runFfmpeg(
    [
      "-y", "-v", "error",
      "-i", sourcePath,
      // Never taller than 480, never enlarged; `-2` keeps the width even for the encoder.
      "-vf", "scale=-2:min(480\\,ih)",
      "-c:v", "libx264", "-preset", "veryfast", "-b:v", "600k", "-maxrate", "700k", "-bufsize", "1200k", "-pix_fmt", "yuv420p",
      "-ac", "1", "-c:a", "aac", "-b:a", "48k",
      "-movflags", "+faststart",
      path,
    ],
    { timeoutMs: STEP_TIMEOUT_MS },
  );
  return path;
}

/** One frame as a JPEG from the original at `atMs`, its longest side at most 2,000 pixels, never enlarged. */
export async function cutFrame(sourcePath: string, outDir: string, n: number, atMs: number): Promise<string> {
  const path = join(outDir, `frame-${n}.jpg`);
  const side = FRAME_LONGEST_SIDE;
  await runFfmpeg(
    [
      "-y", "-v", "error",
      "-ss", (atMs / 1000).toFixed(3),
      "-i", sourcePath,
      "-frames:v", "1",
      "-vf", `scale='if(gt(iw,ih),min(${side},iw),-2)':'if(gt(iw,ih),-2,min(${side},ih))'`,
      "-q:v", "3",
      path,
    ],
    { timeoutMs: STEP_TIMEOUT_MS },
  );
  return path;
}
