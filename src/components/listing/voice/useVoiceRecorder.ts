"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MIC_PROBLEM, pickRecordingType, problemOf, RECORD_LIMIT_MS, SILENT_AFTER_MS, SOUND_LEVEL, STOPPED_BY, type MicProblem, type Recording, type StoppedBy } from "./voice-recorder";

export const RECORDER = { IDLE: "idle", STARTING: "starting", RECORDING: "recording", KEPT: "kept" } as const;
export type RecorderPhase = (typeof RECORDER)[keyof typeof RECORDER];

interface Options {
  /** A note the person sent or the limit sent: the caller uploads it. */
  onRecorded: (recording: Recording, by: StoppedBy) => void;
}

const TICK_MS = 100;

/**
 * The recorder in the box (voice-input D3, ux.md V2): the microphone, a clock and level, the two-minute stop, and what
 * a call or a locked screen does (it stops and keeps what it has, Q10). It holds no upload; `onRecorded` hands the bytes on.
 */
export function useVoiceRecorder({ onRecorded }: Options) {
  const [phase, setPhase] = useState<RecorderPhase>(RECORDER.IDLE);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [level, setLevel] = useState(0);
  const [silent, setSilent] = useState(false);
  const [problem, setProblem] = useState<MicProblem | null>(null);
  const [kept, setKept] = useState<{ recording: Recording; by: StoppedBy } | null>(null);

  const latest = useRef(onRecorded);
  latest.current = onRecorded;
  const live = useRef<{ recorder: MediaRecorder; stream: MediaStream; chunks: Blob[]; mime: Recording["mime"]; startedAt: number; context: AudioContext | null; timer: ReturnType<typeof setInterval>; by: StoppedBy | null; discard: boolean } | null>(null);
  const starting = useRef(false);
  /** Set by the bin or by leaving while the microphone is still starting: the stream that arrives is let go at once. */
  const cancelled = useRef(false);
  const disposed = useRef(false);
  const sending = useRef(false);

  const release = useCallback(() => {
    const held = live.current;
    if (!held) return;
    clearInterval(held.timer);
    held.stream.getTracks().forEach((track) => track.stop());
    void held.context?.close().catch(() => undefined);
  }, []);

  const finish = useCallback(
    (held: NonNullable<typeof live.current>) => {
      live.current = null;
      setLevel(0);
      setSilent(false);
      if (held.discard) {
        setPhase(RECORDER.IDLE);
        setElapsedMs(0);
        return;
      }
      const durationMs = Math.min(RECORD_LIMIT_MS, Math.max(1, Date.now() - held.startedAt));
      const recording: Recording = { blob: new Blob(held.chunks, { type: held.mime }), mime: held.mime, durationMs };
      const by = held.by ?? STOPPED_BY.SEND;
      setElapsedMs(durationMs);
      if (by === STOPPED_BY.INTERRUPTED || by === STOPPED_BY.MIC_DROPPED) {
        setKept({ recording, by });
        setPhase(RECORDER.KEPT);
        return;
      }
      setPhase(RECORDER.IDLE);
      latest.current(recording, by);
    },
    [],
  );

  const stopWith = useCallback(
    (by: StoppedBy | "discard") => {
      const held = live.current;
      if (!held || held.by || held.discard) return;
      if (by === "discard") held.discard = true;
      else held.by = by;
      release();
      if (held.recorder.state !== "inactive") held.recorder.stop();
      else finish(held);
    },
    [release, finish],
  );

  const start = useCallback(async () => {
    if (starting.current || live.current) return;
    setProblem(null);
    setKept(null);
    sending.current = false;
    const picked = typeof MediaRecorder === "undefined" ? null : pickRecordingType((type) => MediaRecorder.isTypeSupported(type));
    if (!picked || !navigator.mediaDevices?.getUserMedia) {
      setProblem(MIC_PROBLEM.UNSUPPORTED);
      return;
    }
    starting.current = true;
    cancelled.current = false;
    setPhase(RECORDER.STARTING);
    setElapsedMs(0);
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (disposed.current || cancelled.current) {
        stream.getTracks().forEach((track) => track.stop());
        if (!disposed.current) setPhase(RECORDER.IDLE);
        return;
      }
      const recorder = new MediaRecorder(stream, { mimeType: picked.type });
      const chunks: Blob[] = [];
      let analyser: AnalyserNode | null = null;
      try {
        context = new AudioContext();
        analyser = context.createAnalyser();
        context.createMediaStreamSource(stream).connect(analyser);
      } catch {
        // No meter on a browser without it: the clock still runs.
      }
      const samples = new Uint8Array(analyser?.fftSize ?? 0);
      const startedAt = Date.now();
      let lastSound = startedAt;
      const timer = setInterval(() => {
        const now = Date.now();
        const spent = now - startedAt;
        setElapsedMs((was) => (Math.floor(was / 1000) === Math.floor(spent / 1000) ? was : spent));
        if (analyser) {
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
          const rms = Math.sqrt(sum / (samples.length || 1));
          setLevel(Math.round(Math.min(1, rms * 4) * 11) / 11);
          if (rms >= SOUND_LEVEL) lastSound = now;
          setSilent(now - lastSound >= SILENT_AFTER_MS);
        }
        if (spent >= RECORD_LIMIT_MS) stopWith(STOPPED_BY.LIMIT);
      }, TICK_MS);
      const live_stream = stream;
      const held = { recorder, stream: live_stream, chunks, mime: picked.mime, startedAt, context, timer, by: null as StoppedBy | null, discard: false };
      live.current = held;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => finish(held);
      stream.getAudioTracks().forEach((track) => track.addEventListener("ended", () => stopWith(STOPPED_BY.MIC_DROPPED)));
      recorder.start(1000);
      setPhase(RECORDER.RECORDING);
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      void context?.close().catch(() => undefined);
      setProblem(problemOf(error));
      setPhase(RECORDER.IDLE);
    } finally {
      starting.current = false;
    }
  }, [stopWith, finish]);

  // A call, a locked screen or another app: stop and keep what it has (Q10).
  useEffect(() => {
    const away = () => document.visibilityState === "hidden" && stopWith(STOPPED_BY.INTERRUPTED);
    document.addEventListener("visibilitychange", away);
    return () => document.removeEventListener("visibilitychange", away);
  }, [stopWith]);

  // Leaving the screen is a discard: no microphone is left open behind it.
  useEffect(
    () => () => {
      disposed.current = true;
      const held = live.current;
      if (!held) return;
      held.discard = true;
      release();
      live.current = null;
    },
    [release],
  );

  return {
    phase,
    elapsedMs,
    level,
    silent,
    problem,
    kept,
    start,
    /** The arrow: what is recorded goes on (or, from a kept note, what was kept). */
    send: useCallback(() => {
      if (live.current) return stopWith(STOPPED_BY.SEND);
      if (!kept || sending.current) return;
      sending.current = true;
      setPhase(RECORDER.IDLE);
      setKept(null);
      latest.current(kept.recording, STOPPED_BY.SEND);
    }, [kept, stopWith]),
    /** The bin: the box is as it was. */
    discard: useCallback(() => {
      setKept(null);
      setProblem(null);
      if (live.current) stopWith("discard");
      else {
        if (starting.current) cancelled.current = true;
        setPhase(RECORDER.IDLE);
      }
    }, [stopWith]),
    clearProblem: useCallback(() => setProblem(null), []),
  };
}
