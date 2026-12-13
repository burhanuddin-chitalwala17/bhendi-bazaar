"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { formatDuration } from "@/lib/format";
import { THREAD_COPY } from "./inbox-copy";

const SPEEDS = [1, 1.5] as const;

/** A voice note that plays in the thread (R8, Q5): play or pause, its length, 1× or 1.5×. */
export function VoiceNote({ src }: { src: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [length, setLength] = useState<number | null>(null);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [failed, setFailed] = useState(false);

  const toggle = () => {
    const player = audio.current;
    if (!player) return;
    if (player.paused) void player.play().catch(() => setFailed(true));
    else player.pause();
  };

  const nextSpeed = () => {
    const next = speed === SPEEDS[0] ? SPEEDS[1] : SPEEDS[0];
    setSpeed(next);
    if (audio.current) audio.current.playbackRate = next;
  };

  if (failed) return <p className="text-small text-muted-foreground">{THREAD_COPY.cannotPlay}</p>;

  return (
    <div className="flex items-center gap-2">
      <audio
        ref={audio}
        src={src}
        preload="none"
        onLoadedMetadata={(event) => Number.isFinite(event.currentTarget.duration) && setLength(event.currentTarget.duration)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />
      <Button variant="secondary" shape="icon" size="lg" className="rounded-full" onClick={toggle} aria-label={playing ? THREAD_COPY.pause : THREAD_COPY.play}>
        <Icon name={playing ? "pause" : "play"} size="md" />
      </Button>
      <span className="text-small tabular-nums text-muted-foreground">{length === null ? THREAD_COPY.lengthUnknown : formatDuration(length * 1000)}</span>
      <Button variant="ghost" size="sm" onClick={nextSpeed} aria-label={THREAD_COPY.speedLabel}>
        {THREAD_COPY.speed(speed)}
      </Button>
    </div>
  );
}
