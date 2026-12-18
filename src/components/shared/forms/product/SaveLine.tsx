"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { SAVE_STATE, type SaveState } from "./useDraftAutosave";
import { SAVE_LINE_COPY } from "./draft-copy";

/** "Draft saved 2 minutes ago", from the minutes since the last save (ux.md S2 Success). */
export function savedWords(savedAt: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - savedAt.getTime()) / 60_000);
  if (minutes < 1) return SAVE_LINE_COPY.justNow;
  if (minutes < 60) return SAVE_LINE_COPY.minutesAgo(minutes);
  return SAVE_LINE_COPY.hoursAgo(Math.floor(minutes / 60));
}

/**
 * The line over Put on sale (ux.md S2): what the draft's save is doing. It never wraps and is never a spinner over the
 * form; a refused field's count opens the first one (R15).
 */
export function SaveLine({
  state,
  savedAt,
  now = new Date(),
  toFix,
  waitingPhotos,
  onShow,
}: {
  state: SaveState;
  savedAt: Date | null;
  now?: Date;
  /** How many fields the server refused and the step chips count. */
  toFix: number;
  waitingPhotos: number;
  onShow: () => void;
}) {
  if (toFix > 0 && state !== SAVE_STATE.OFFLINE) {
    return (
      <Button type="button" variant="ghost" size="sm" className="h-auto min-h-0 w-full justify-start whitespace-normal p-0 text-destructive" onClick={onShow}>
        <span role="status" className="truncate">{SAVE_LINE_COPY.toFix(toFix)}</span>
      </Button>
    );
  }
  if (state === SAVE_STATE.OFFLINE) {
    return (
      <div role="status" className="space-y-0.5">
        <p className="flex items-center gap-1.5 truncate text-warning">
          <Icon name="warning" size="sm" tone="warning" />
          {SAVE_LINE_COPY.notSavedYet}
        </p>
        <p className="text-caption text-muted-foreground">{SAVE_LINE_COPY.waiting(waitingPhotos)}</p>
      </div>
    );
  }
  const words =
    state === SAVE_STATE.SAVING
      ? SAVE_LINE_COPY.saving
      : savedAt && (state === SAVE_STATE.SAVED || state === SAVE_STATE.REFUSED)
        ? savedWords(savedAt, now)
        : savedAt
          ? savedWords(savedAt, now)
          : SAVE_LINE_COPY.idle;
  return (
    <p role="status" className="truncate">
      {words}
    </p>
  );
}
