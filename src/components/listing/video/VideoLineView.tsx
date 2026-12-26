"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { CANCELLABLE, LINE, type VideoLine } from "./video-line";
import { VIDEO_COPY } from "./video-copy";

/** A screen reader hears the upload every quarter, not every percent (video-input D3). */
export const announcedPercent = (percent: number) => Math.floor(percent / 25) * 25;

interface Props {
  line: VideoLine;
  /** A frame of the picked video drawn on this phone, or null: the icon stays (D4). */
  thumbnail?: string | null;
  announceRead: boolean;
  onCancel: () => void;
  onTryAgain: () => void;
  onPickAnother: () => void;
  onAddPhotos: () => void;
}

/** The line under the photo slots (video-input D3, D4): Making it smaller, Uploading with a bar and Cancel, Watching, and what went wrong. */
export function VideoLineView({ line, thumbnail, announceRead, onCancel, onTryAgain, onPickAnother, onAddPhotos }: Props) {
  if (line.kind === LINE.NONE) return null;
  const L = VIDEO_COPY.line;
  // What was found is the card's own words (D5); the line only announces that the read is done.
  if (line.kind === LINE.READY) return <div className="sr-only"><p>{L.ready}</p><p aria-live="polite">{announceRead ? L.announceRead : ""}</p></div>;
  const percent = line.percent ?? 0;
  const failing = line.kind === LINE.FAILED || line.kind === LINE.UNUSABLE || line.kind === LINE.COULD_NOT_READ;
  const words =
    line.kind === LINE.SHRINKING ? L.making
    : line.kind === LINE.UPLOADING ? (line.resumed ? L.resumed(percent) : L.uploading(percent))
    : line.kind === LINE.PAUSED ? L.paused
    : line.kind === LINE.FAILED ? L.failed
    : line.kind === LINE.UNUSABLE ? L.unusable
    : line.kind === LINE.COULD_NOT_READ ? L.couldNotRead
    : L.watching;
  const bar = line.kind === LINE.UPLOADING || line.kind === LINE.PAUSED || line.kind === LINE.FAILED;
  return (
    <div className="space-y-2 rounded-card border border-border bg-card p-3" data-testid="video-line">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-field bg-muted" aria-label={thumbnail ? undefined : L.thumbnail}>
          {thumbnail ? (
            // A data link drawn on this phone: nothing to optimise or fetch.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbnail} alt={L.thumbnailPicture} className="size-full object-cover" />
          ) : (
            <Icon name="video" />
          )}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p role={line.kind === LINE.UPLOADING ? undefined : "status"} className={failing ? "text-small font-medium text-destructive" : "flex items-center gap-2 text-small font-medium text-foreground"}>
            {(line.kind === LINE.SHRINKING || line.kind === LINE.WATCHING) && <Spinner />}
            {words}
          </p>
          {line.kind === LINE.WATCHING && <p className="text-small text-muted-foreground">{L.watchingLead}</p>}
          {line.kind === LINE.WATCHING && line.slow && <p className="text-small text-muted-foreground">{L.slow}</p>}
          {line.kind === LINE.UPLOADING && line.minutes != null && <p className="text-caption text-muted-foreground">{L.minutesLeft(line.minutes)}</p>}
        </div>
      </div>
      {bar && (
        <Progress label={L.announcePercent(announcedPercent(percent))} value={announcedPercent(percent)} />
      )}
      <div className="flex flex-wrap gap-2">
        {(line.kind === LINE.FAILED || line.kind === LINE.COULD_NOT_READ) && <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={onTryAgain}>{L.tryAgain}</Button>}
        {line.kind === LINE.UNUSABLE && <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={onPickAnother}>{L.pickAnother}</Button>}
        {line.kind === LINE.COULD_NOT_READ && <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={onAddPhotos}>{L.addPhotosInstead}</Button>}
        {CANCELLABLE.includes(line.kind) && <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={onCancel}>{L.cancel}</Button>}
      </div>
      <p className="sr-only" aria-live="polite">{announceRead ? L.announceRead : ""}</p>
    </div>
  );
}
