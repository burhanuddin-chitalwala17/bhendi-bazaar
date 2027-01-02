"use client";


import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/shared/overlays/form-dialog";
import { cn } from "@/lib/utils";
import { AllowMicrophone } from "./AllowMicrophone";
import { RECORDER } from "./useVoiceRecorder";
import { VOICE_STATUS } from "./useVoiceNotes";
import type { VoiceBoxView } from "./useVoiceBox";
import { MIC_PROBLEM, STOPPED_BY } from "./voice-recorder";
import { VOICE_COPY } from "./voice-copy";

const NOTE_MAX = 2_000;

interface Props {
  /** Drawn inside a surface that already has the border (the chat's message box): no border, shadow or ring of its own. */
  bare?: boolean;
  voice: VoiceBoxView;
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  hint?: ReactNode;
  rows?: number;
}

/** How long "Starting…" waits before saying the browser may be asking for permission. */
const STARTING_SLOW_MS = 4_000;

/** A line under the box that is read out as it appears. */
function Line({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="status" className="space-y-2 rounded-field border border-border bg-muted/40 p-3">
      <p className="text-small text-foreground">{children}</p>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

/** The meter: eleven bars lit by the live level, with the words "listening" beside it for screen readers (V2). */
function Meter({ level }: { level: number }) {
  return (
    <div className="flex h-8 items-end gap-1" role="img" aria-label={VOICE_COPY.level}>
      {Array.from({ length: 11 }, (_, i) => (
        <span key={i} className={cn("w-1.5 rounded-full bg-primary transition-all duration-fast motion-reduce:transition-none", i / 11 < level ? "h-8" : "h-2 opacity-40")} />
      ))}
    </div>
  );
}

/**
 * A notes-style box with a microphone inside it (voice-input ux.md V1-V4): the box turns into the recorder, a sent note is
 * written out under it, and the words land back in it to correct. It renders; `useVoiceBox` holds the state.
 */
export function VoiceBox({ voice, value, onChange, label, placeholder, hint, rows = 2, bare = false }: Props) {
  const { recorder, notes } = voice;
  const status = notes.view.status;
  const over = value.length > NOTE_MAX;
  const kept = recorder.phase === RECORDER.KEPT ? recorder.kept : null;

  return (
    <div className="space-y-2">
      {/* The box stays where it is: the words a note becomes land back in it, to correct before sending. */}
      <div className="relative">
        <Textarea
          aria-label={label}
          dir="auto"
          rows={rows}
          className={cn("max-h-32 overflow-y-auto", voice.available && "pe-12", bare && "min-h-11 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent")}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {voice.available && (
          <Button type="button" variant="ghost" shape="icon" size="sm" className="absolute end-1 top-1 size-11 md:size-9" aria-label={VOICE_COPY.speak} onClick={voice.tap}>
            <Icon name="microphone" size="md" />
          </Button>
        )}
      </div>
      {/* Recording is a moment of its own: a centred card over the page, one big control to finish (owner, 2026-12-31). */}
      <FormDialog open={recorder.phase !== RECORDER.IDLE && !voice.allowOpen} onOpenChange={(open) => !open && recorder.discard()} title={VOICE_COPY.recordingTitle}>
        <div className="flex flex-col items-center gap-5 py-4 text-center" data-testid="voice-recorder">
          {recorder.phase === RECORDER.STARTING ? (
            <StartingWait onCancel={recorder.discard} />
          ) : (
            <>
              <div className={cn("flex size-20 items-center justify-center rounded-full", kept ? "bg-muted" : "bg-primary/10")}>
                <Icon name="microphone" size="xl" tone={kept ? "muted" : undefined} />
              </div>
              {kept ? null : <Meter level={recorder.level} />}
              <p className="text-title font-semibold tabular-nums text-foreground">
                {kept ? (kept.by === STOPPED_BY.MIC_DROPPED ? VOICE_COPY.micStoppedAt(voice.elapsed) : VOICE_COPY.stoppedAt(voice.elapsed)) : VOICE_COPY.listening(voice.elapsed)}
              </p>
              {voice.warn && <p className="text-small font-medium text-warning">{VOICE_COPY.secondsLeft}</p>}
              {!kept && recorder.silent && <p className="text-small text-muted-foreground">{VOICE_COPY.cantHear}</p>}
              <p className="max-w-sm text-small text-muted-foreground">{VOICE_COPY.hint}</p>
              <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-center">
                <Button type="button" variant="outline" className="min-h-11" onClick={recorder.discard}>
                  <Icon name="delete" size="sm" />
                  {VOICE_COPY.startOver}
                </Button>
                <Button type="button" className="min-h-11" aria-label={VOICE_COPY.send} onClick={recorder.send}>
                  <Icon name="send" size="sm" />
                  {VOICE_COPY.done}
                </Button>
              </div>
            </>
          )}
        </div>
      </FormDialog>
      {/* The time every 30 seconds and "15 seconds left" at once, politely (V2). */}
      <p className="sr-only" aria-live="polite">{voice.live}</p>
      <p className="sr-only" aria-live="polite">{voice.announce}</p>
      {hint}
      {over && <p role="alert" className="text-caption text-destructive">{VOICE_COPY.overLimit(value.length)}</p>}

      {voice.tapNotice && <Line action={<Button type="button" size="sm" variant="ghost" onClick={voice.clearNotice}>{VOICE_COPY.close}</Button>}>{voice.tapNotice}</Line>}
      {recorder.problem === MIC_PROBLEM.BUSY && (
        <Line action={<Button type="button" size="sm" variant="outline" onClick={() => void recorder.start()}>{VOICE_COPY.tryAgain}</Button>}>{VOICE_COPY.micBusy}</Line>
      )}
      {recorder.problem === MIC_PROBLEM.UNSUPPORTED && (
        <Line action={<Button type="button" size="sm" variant="ghost" onClick={voice.typeInstead}>{VOICE_COPY.close}</Button>}>{VOICE_COPY.micUnsupported}</Line>
      )}
      <AllowMicrophone open={voice.allowOpen} still={voice.stillBlocked} onTryAgain={voice.tryAllowAgain} onTypeInstead={voice.typeInstead} />

      {status === VOICE_STATUS.WRITING && (
        <p role="status" className="flex items-center gap-2 text-small text-muted-foreground">
          <Spinner />
          {VOICE_COPY.writing}
        </p>
      )}
      {status === VOICE_STATUS.WRITING && voice.sentByLimit && <p role="status" className="text-small text-foreground">{VOICE_COPY.limitSent}</p>}
      {status === VOICE_STATUS.WRITING && notes.slow && <p role="status" className="text-small text-muted-foreground">{VOICE_COPY.stillWritingSlow}</p>}
      {status === VOICE_STATUS.WAITING_OFFLINE && <Line>{VOICE_COPY.offline}</Line>}
      {status === VOICE_STATUS.WAITING_DRAFT && <Line>{VOICE_COPY.waitingForDraft}</Line>}
      {status === VOICE_STATUS.TRY_AGAIN && (
        <Line
          action={
            <>
              <Button type="button" size="sm" variant="outline" onClick={() => void notes.retry()}>{VOICE_COPY.tryAgain}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => void notes.drop()}>{VOICE_COPY.typeInstead}</Button>
            </>
          }
        >
          {VOICE_COPY.couldNot}
        </Line>
      )}
      {(status === VOICE_STATUS.NOTHING_HEARD || status === VOICE_STATUS.TOO_NOISY) && (
        <Line
          action={
            <>
              <Button type="button" size="sm" variant="outline" onClick={voice.tap}>{VOICE_COPY.tryAgain}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={notes.close}>{VOICE_COPY.typeInstead}</Button>
            </>
          }
        >
          {status === VOICE_STATUS.NOTHING_HEARD ? VOICE_COPY.nothingHeard : VOICE_COPY.tooNoisy}
        </Line>
      )}
      {status === VOICE_STATUS.CANNOT && (
        <Line action={<Button type="button" size="sm" variant="ghost" onClick={notes.close}>{VOICE_COPY.typeInstead}</Button>}>{VOICE_COPY.couldNot}</Line>
      )}
      {voice.blockedNote && <Line action={<Button type="button" size="sm" variant="ghost" onClick={notes.close}>{VOICE_COPY.close}</Button>}>{voice.blockedNote}</Line>}

      {voice.mark && (
        <div className="space-y-1">
          <p className="flex items-center gap-1 text-caption font-medium text-muted-foreground">
            <Icon name="microphone" size="xs" />
            {VOICE_COPY.fromVoice}
          </p>
          <p className="text-caption text-muted-foreground">{VOICE_COPY.writtenFromVoice}</p>
          {voice.mark.partial && <p className="text-caption text-muted-foreground">{VOICE_COPY.partial}</p>}
        </div>
      )}

      <FormDialog open={voice.leave.asking} onOpenChange={(open) => !open && voice.leave.keep()} title={VOICE_COPY.discardTitle}>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={voice.leave.discard}>{VOICE_COPY.discard}</Button>
          <Button type="button" onClick={voice.leave.keep}>{VOICE_COPY.keepRecording}</Button>
        </div>
      </FormDialog>
    </div>
  );
}

/** Waiting on the browser to hand over the microphone. Past a few seconds that is its own prompt, easy to miss behind the overlay. */
function StartingWait({ onCancel }: { onCancel: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), STARTING_SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      <Spinner />
      <p role="status" className="text-body text-muted-foreground">{slow ? VOICE_COPY.startingSlow : VOICE_COPY.starting}</p>
      {slow && <p className="max-w-sm text-small text-muted-foreground">{VOICE_COPY.startingSlowHint}</p>}
      <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>{VOICE_COPY.cancel}</Button>
    </>
  );
}
