"use client";

import { useCallback, useRef, useState } from "react";
import { canShrinkHere } from "./useVideoShrink";
import { checkFile, checkLength, estimateMb, mimeOf, readDurationMs, VIDEO_PROBLEM, type VideoProblem } from "./video-checks";

export const PICK = { IDLE: "idle", CHECKING: "checking", READY: "ready", PROBLEM: "problem", UNREADABLE: "unreadable" } as const;
export type PickPhase = (typeof PICK)[keyof typeof PICK];

export interface PickedVideo {
  file: File;
  durationMs: number;
  mime: string;
  /** "About {n} MB", before Use this video. */
  megabytes: number;
  /** Whether the phone will make it smaller (the line is then the estimate, not the file's own size). */
  willShrink: boolean;
}

export interface PickState {
  phase: PickPhase;
  picked: PickedVideo | null;
  problem: VideoProblem | null;
  /** The file's own length, for "This video is {m:ss}", when that is the problem. */
  problemMs: number | null;
  problemBytes: number | null;
  /** "One video at a time — we used the first." */
  several: boolean;
}

const IDLE: PickState = { phase: PICK.IDLE, picked: null, problem: null, problemMs: null, problemBytes: null, several: false };

interface Options {
  /** For a test: reads the picked file's length. */
  readDuration?: (file: File) => Promise<number>;
  canShrink?: () => boolean;
}

/**
 * The sheet's picking (video-input D2): only the first file of several, the type and size before anything else, then the length
 * from the file's own metadata, rounded up. Nothing is sent; a refused file leaves the sheet where it was with D2's own words.
 */
export function useVideoPick(options: Options = {}) {
  const [state, setState] = useState<PickState>(IDLE);
  const last = useRef<File | null>(null);
  const token = useRef(0);
  const latest = useRef(options);
  latest.current = options;

  const check = useCallback(async (file: File, several: boolean) => {
    const mine = ++token.current;
    last.current = file;
    const fileProblem = checkFile(file);
    if (fileProblem) return setState({ ...IDLE, phase: PICK.PROBLEM, problem: fileProblem, problemBytes: file.size, several });
    setState({ ...IDLE, phase: PICK.CHECKING, several });
    let durationMs: number;
    try {
      durationMs = await (latest.current.readDuration ?? readDurationMs)(file);
    } catch {
      if (token.current === mine) setState({ ...IDLE, phase: PICK.UNREADABLE, several });
      return;
    }
    if (token.current !== mine) return;
    const lengthProblem = checkLength(durationMs);
    if (lengthProblem) return setState({ ...IDLE, phase: PICK.PROBLEM, problem: lengthProblem, problemMs: durationMs, several });
    const willShrink = (latest.current.canShrink ?? canShrinkHere)();
    setState({
      ...IDLE,
      phase: PICK.READY,
      several,
      picked: { file, durationMs, mime: mimeOf(file) ?? file.type, willShrink, megabytes: estimateMb(durationMs, file.size, willShrink) },
    });
  }, []);

  const pick = useCallback((files: readonly File[]) => (files[0] ? check(files[0], files.length > 1) : undefined), [check]);
  /** Try again after a file the phone could not open: the same file, read again. */
  const again = useCallback(() => (last.current ? check(last.current, false) : undefined), [check]);
  const clear = useCallback(() => {
    token.current += 1;
    last.current = null;
    setState(IDLE);
  }, []);

  return { state, pick, again, clear };
}
export type VideoPick = ReturnType<typeof useVideoPick>;
export { VIDEO_PROBLEM };
