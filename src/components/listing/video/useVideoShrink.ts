"use client";

import { useCallback } from "react";
import { SHRINK } from "./video-checks";

/** What the phone made of the picked video: the file to send, and whether it is the smaller one or the one as picked. */
export interface Shrunk {
  blob: Blob;
  mime: string;
  shrunk: boolean;
}

/** The package, behind a seam a test can replace: it is loaded only here, only when a video is being made smaller (D2). */
export type MediaTools = typeof import("mediabunny");
export const loadMediaTools = (): Promise<MediaTools> => import("mediabunny");

/** Where the phone can encode: WebCodecs' video encoder, and nothing else is looked at before then. */
export const canShrinkHere = () => typeof VideoEncoder !== "undefined";

/**
 * Converts to MP4, H.264 at 720p and about 2 Mbit/s, with AAC sound where the browser encodes it and the sound as it is
 * otherwise (video-input D2). Any failure, or a result no smaller, answers the file as picked: the video still goes.
 */
export async function shrinkVideo(file: File, tools: () => Promise<MediaTools> = loadMediaTools, signal?: AbortSignal, giveUpMs: number = SHRINK.giveUpMs): Promise<Shrunk> {
  const asPicked: Shrunk = { blob: file, mime: file.type, shrunk: false };
  if (!canShrinkHere()) return asPicked;
  let conversion: Awaited<ReturnType<MediaTools["Conversion"]["init"]>> | null = null;
  try {
    const { Input, Output, BlobSource, BufferTarget, Mp4OutputFormat, ALL_FORMATS, Conversion, canEncodeVideo, canEncodeAudio } = await tools();
    if (!(await canEncodeVideo("avc", { bitrate: SHRINK.videoBps }))) return asPicked;
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) return asPicked;
    const short = Math.min(track.displayWidth, track.displayHeight);
    const portrait = track.displayHeight > track.displayWidth;
    const scale = short > SHRINK.shortSide ? (portrait ? { width: SHRINK.shortSide } : { height: SHRINK.shortSide }) : {};
    const audioOk = await canEncodeAudio("aac", { bitrate: SHRINK.audioBps }).catch(() => false);
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat(), target });
    conversion = await Conversion.init({
      input,
      output,
      video: { codec: "avc", bitrate: SHRINK.videoBps, ...scale },
      audio: audioOk ? { codec: "aac", bitrate: SHRINK.audioBps } : {},
    });
    if (!conversion.isValid) return asPicked;
    const stop = () => void conversion?.cancel();
    signal?.addEventListener("abort", stop, { once: true });
    // One overall limit: a conversion that hangs would hold the shop at "Making it smaller" for ever (D2).
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<"late">((resolve) => (timer = setTimeout(() => resolve("late"), giveUpMs)));
    try {
      if ((await Promise.race([conversion.execute().then(() => "done" as const), late])) === "late") {
        stop();
        return asPicked;
      }
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
    }
    const buffer = target.buffer;
    if (!buffer || buffer.byteLength === 0 || buffer.byteLength >= file.size) return asPicked;
    return { blob: new Blob([buffer], { type: "video/mp4" }), mime: "video/mp4", shrunk: true };
  } catch {
    return asPicked;
  }
}

/** The hook face of it: stable, so a caller's effect does not re-run. */
export function useVideoShrink(tools?: () => Promise<MediaTools>) {
  return useCallback((file: File, signal?: AbortSignal) => shrinkVideo(file, tools, signal), [tools]);
}
