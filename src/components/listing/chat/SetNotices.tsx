"use client";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { ChatLanguage } from "@server/listing/chat/chat.types";
import type { ChatQuestion } from "@server/listing/listing-questions.types";
import { CARD_COPY } from "./chat-copy";
import { savedLine } from "./chat-lines";
import type { ChatSets } from "./useChatSets";

/** Sets that have not been taken yet, each as the line it will become with "Not sent yet" or "Sending…" beside it (C9). */
export function PendingSets({ sets, questions, onSale, language }: { sets: ChatSets; questions: readonly ChatQuestion[]; onSale: boolean; language: ChatLanguage }) {
  if (sets.pending.length === 0) return null;
  return (
    <ul aria-label={CARD_COPY.notSentYet} className="flex flex-col items-end gap-3">
      {sets.pending.map((set) => (
        <li key={set.setId} className="flex max-w-prose flex-col items-end gap-1">
          <div className="whitespace-pre-line break-words rounded-card bg-primary px-3 py-2 text-body text-primary-foreground">
            {savedLine(set.facts, { language, onSale, questions })}
          </div>
          <p role="status" className="flex items-center gap-1.5 text-caption text-muted-foreground">
            {set.sending && <Spinner />}
            {set.sending ? CARD_COPY.sending : CARD_COPY.notSentYet}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** "Not saved yet — we'll keep trying." under the header while sets wait (C9 Retryable error). */
export function WaitingLine({ sets }: { sets: ChatSets }) {
  if (!sets.waiting) return null;
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-2 text-small text-muted-foreground">
      <span>{CARD_COPY.notSavedYet}</span>
      {sets.failed && (
        <Button type="button" variant="link" size="sm" className="h-auto min-h-10 p-0" onClick={sets.retry}>{CARD_COPY.tryAgain}</Button>
      )}
    </p>
  );
}

/** Someone else changed it, or it went on sale on another device while sets waited: the shop chooses (C9 Refused, Stale). */
export function SetQuestions({ sets }: { sets: ChatSets }) {
  if (sets.conflict) {
    return (
      <div role="alert" className="space-y-3 rounded-card border border-warning/40 bg-warning/10 p-4">
        <p className="text-body text-foreground">{sets.conflict.who} {CARD_COPY.whichShouldItBe}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" className="min-h-10" onClick={() => void sets.resolveConflict(true)}>{CARD_COPY.keepMine}</Button>
          <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={() => void sets.resolveConflict(false)}>{CARD_COPY.useTheirs}</Button>
        </div>
      </div>
    );
  }
  if (sets.stale) {
    return (
      <div role="alert" className="space-y-3 rounded-card border border-warning/40 bg-warning/10 p-4">
        <p className="text-body text-foreground">{CARD_COPY.putOnSaleElsewhere}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" className="min-h-10" onClick={() => void sets.resolveStale(true)}>{CARD_COPY.send}</Button>
          <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={() => void sets.resolveStale(false)}>{CARD_COPY.discard}</Button>
        </div>
      </div>
    );
  }
  return null;
}

/** Undo, under the last saved set only (C4, Q3). */
export function UndoButton({ sets }: { sets: ChatSets }) {
  return (
    <Button type="button" variant="outline" size="sm" className="min-h-10" pending={sets.undoBusy} onClick={() => void sets.undo()}>{CARD_COPY.undo}</Button>
  );
}

/** The server's own words when Undo is refused ("This changed since — Undo isn't possible now."). */
export function UndoError({ sets }: { sets: ChatSets }) {
  return sets.undoError ? <p role="alert" className="text-right text-small text-destructive">{sets.undoError}</p> : null;
}
