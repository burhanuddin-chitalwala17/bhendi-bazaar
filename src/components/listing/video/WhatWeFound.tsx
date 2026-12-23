"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Icon } from "@/components/ui/icon";
import { Textarea } from "@/components/ui/textarea";
import { ASSIST_COPY } from "@/components/shared/forms/product/assist-copy";
import { VIDEO_FAILURE } from "@server/content/video/video.constants";
import type { VideoReadDTO } from "@server/content/video/video.types";
import { VOICE_COPY } from "@/components/listing/voice/voice-copy";
import { USE, type UseState } from "./useUseVideo";
import { FOUND, FOUND_WORDS_MAX, useVideoRead } from "./useVideoRead";
import type { VideoUseBody } from "./videoApiClient";
import { VIDEO_COPY } from "./video-copy";

interface Props {
  read: VideoReadDTO;
  /** Everything already in the gallery: ticked frames may not take it past its limit. */
  galleryCount: number;
  /** The notes typed since the upload, sent so the server knows whether to write again. */
  notes: string;
  busy: boolean;
  /** Why the last Write it for me did not go (D5 Refused, Retryable). */
  problem: UseState;
  onWrite: (body: VideoUseBody) => void;
  /** Add photos / Type a note on a read with nothing to offer, and Close on one that is already used or expired: lets go of the card. */
  onLeave: () => void;
  /** The numbers rows, where the surface has them (the form); the chat keeps them for its numbers card (C5). */
  numbers?: ReactNode;
}

const reasonWords = (read: VideoReadDTO) => {
  const L = VIDEO_COPY.found;
  const seen = read.failure === VIDEO_FAILURE.TOO_DARK ? L.dark : L.nothingShown;
  return L.couldntMake(L.both(seen, L.heardNothing));
};

/** Why Write it for me did not go, in the words the screen already has for each (D5 Refused, Retryable). */
function Problem({ problem }: { problem: UseState }) {
  const text =
    problem.kind === USE.ALREADY_USED ? VIDEO_COPY.found.alreadyUsed
    : problem.kind === USE.EXPIRED ? VIDEO_COPY.found.expired
    : problem.kind === USE.NOT_READ ? (problem.message ?? ASSIST_COPY.failed)
    : problem.kind === USE.OFFLINE ? ASSIST_COPY.offline
    : problem.kind === USE.FAILED ? ASSIST_COPY.failed
    : null;
  return text ? <p role="alert" className="rounded-field border border-border bg-muted/40 p-3 text-small text-foreground">{text}</p> : null;
}

/**
 * "What we found in your video" (video-input ux.md D5): up to four frames to tick, the words to correct, the numbers where the
 * surface has them, and Write it for me. It renders; `useVideoRead` holds what is ticked and typed and `useUseVideo` makes the call.
 * A card in the chat's message list, the panel on the form's Photos and video step.
 */
export function WhatWeFound({ read, galleryCount, notes, busy, problem, onWrite, onLeave, numbers }: Props) {
  const L = VIDEO_COPY.found;
  const state = useVideoRead(read, galleryCount);
  const gone = problem.kind === USE.ALREADY_USED || problem.kind === USE.EXPIRED;

  if (read.expired || gone) {
    return (
      <section aria-label={L.title} className="space-y-3 rounded-card border border-border bg-card p-4" data-testid="what-we-found">
        <p role="status" className="text-body text-foreground">{read.expired ? L.expired : L.alreadyUsed}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={onLeave}>{read.expired ? L.addPhotos : VIDEO_COPY.link.close}</Button>
      </section>
    );
  }

  if (state.kind === FOUND.EMPTY) {
    return (
      <section aria-label={L.title} className="space-y-3 rounded-card border border-border bg-card p-4" data-testid="what-we-found">
        <h3 className="text-label font-semibold text-foreground">{L.title}</h3>
        <p role="status" className="text-body text-foreground">{reasonWords(read)}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={onLeave}>{L.addPhotos}</Button>
          <Button type="button" variant="ghost" className="min-h-11" onClick={onLeave}>{L.typeNote}</Button>
        </div>
      </section>
    );
  }

  const list = state.ticked.length > 0 ? state.ticked.map((n) => read.frames.find((f) => f.n === n)?.caption).filter(Boolean).join(", ") : read.frames.map((f) => f.caption).join(", ");
  return (
    <section aria-label={L.title} className="space-y-4 rounded-card border border-border bg-card p-4" data-testid="what-we-found">
      <div className="space-y-1">
        <h3 className="text-label font-semibold text-foreground">{L.title}</h3>
        <p className="text-small text-muted-foreground">{L.lead}</p>
      </div>

      {read.frames.length > 0 ? (
        <div className="space-y-2">
          <p className="text-label font-semibold text-foreground">{L.usePhotos}</p>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {read.frames.map((frame) => (
              <li key={frame.n} className="space-y-1">
                <div className="relative aspect-square overflow-hidden rounded-field bg-muted">
                  <Image src={frame.url} alt="" fill sizes="(min-width: 768px) 25vw, 50vw" className="object-cover" />
                </div>
                <Checkbox label={frame.caption} checked={state.ticked.includes(frame.n)} onChange={() => state.toggle(frame.n)} className="mt-1" />
              </li>
            ))}
          </ul>
          <p className="text-caption text-muted-foreground">{L.ticked(state.ticked.length, read.frames.length)}</p>
          {list && <p className="text-caption text-muted-foreground">{L.clearest(list)}</p>}
          {state.over && <p role="status" className="text-small text-destructive">{L.tooMany(state.max)}</p>}
        </div>
      ) : (
        <p role="status" className="text-small text-muted-foreground">{L.noFrames}</p>
      )}

      <div className="space-y-2">
        <label htmlFor={`found-words-${read.id}`} className="block text-label font-semibold text-foreground">
          {L.heard} · <span className="font-normal text-muted-foreground">{L.correct}</span>
        </label>
        <Textarea id={`found-words-${read.id}`} dir="auto" rows={3} className="max-h-40 overflow-y-auto" maxLength={FOUND_WORDS_MAX} value={state.text} onChange={(event) => state.setText(event.target.value)} />
        {state.kind === FOUND.NO_WORDS && <p className="text-small text-muted-foreground">{L.noWords}</p>}
        {read.text && (
          <p className="flex items-center gap-1 text-caption font-medium text-muted-foreground">
            <Icon name="microphone" size="xs" />
            {VOICE_COPY.fromVoice}
          </p>
        )}
        {read.partial && <p className="text-caption text-muted-foreground">{VOICE_COPY.partial}</p>}
        {read.contactHeard && <p className="text-caption text-muted-foreground">{ASSIST_COPY.stripped}</p>}
      </div>

      {numbers}

      <Problem problem={problem} />
      <Button type="button" className="w-full sm:w-auto" pending={busy} onClick={() => onWrite(state.body(notes))}>{L.writeIt}</Button>
      <p className="text-caption text-muted-foreground">{read.showToBuyers ? L.gallery : L.private}</p>
    </section>
  );
}
