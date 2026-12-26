"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ASSIST_COPY } from "./assist-copy";
import { NOTES_COUNTER_FROM, NOTES_MAX_CHARS, PANEL, type PanelState } from "./assist-panel";
import type { AssistFlow } from "./useAssistFlow";
import { HeardNumbers } from "@/components/listing/voice/HeardNumbers";
import { useHeardNumbers, type HeardFill, type HeardPlace } from "@/components/listing/voice/useHeardNumbers";
import { FACT } from "@server/listing/listing-facts";
import { VoiceBox } from "@/components/listing/voice/VoiceBox";
import { useVoiceBox } from "@/components/listing/voice/useVoiceBox";
import { VOICE_BOX } from "@server/content/voice/voice.constants";
import { appendWords } from "@/components/listing/voice/voice-text";
import { VOICE_COPY } from "@/components/listing/voice/voice-copy";

/** The count line shows only at five or fewer left of whichever limit is closer (Q23). */
function countLine(usage: AssistFlow["usage"]): string | null {
  if (!usage?.showCount) return null;
  return usage.limitedBy === "day" ? ASSIST_COPY.countDay(usage.left, usage.dailyLimit) : ASSIST_COPY.countMonth(usage.left, usage.monthlyLimit);
}

/** A message with what to do about it (ux.md W1 Empty/Terminal/Refused, W2 errors). */
function Message({ text, action, onAction, second, onSecond, children }: { text: string; action?: string; onAction?: () => void; second?: string; onSecond?: () => void; children?: React.ReactNode }) {
  return (
    <div role="status" className="space-y-3 rounded-field border border-border bg-muted/40 p-3">
      <p className="text-small text-foreground">{text}</p>
      {children}
      {(action || second) && (
        <div className="flex flex-wrap gap-2">
          {action && (
            <Button type="button" size="sm" variant="outline" onClick={onAction}>
              {action}
            </Button>
          )}
          {second && (
            <Button type="button" size="sm" variant="ghost" onClick={onSecond}>
              {second}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** What the panel says for a state that is not the idle panel itself. */
function Notice({ panel, flow, onPhotos, onFillMyself }: { panel: PanelState; flow: AssistFlow; onPhotos: () => void; onFillMyself: () => void }) {
  switch (panel.kind) {
    case PANEL.NO_PHOTO:
      return <Message text={ASSIST_COPY.noPhoto} action={ASSIST_COPY.addPhotos} onAction={onPhotos} />;
    case PANEL.PHOTOS_FAILED:
      return <Message text={ASSIST_COPY.photosFailed} action={ASSIST_COPY.goToPhotos} onAction={onPhotos} />;
    case PANEL.WAITING_UPLOAD:
      return <Message text={ASSIST_COPY.waitingUpload} />;
    case PANEL.OFFLINE:
      return <Message text={ASSIST_COPY.offline} action={ASSIST_COPY.close} onAction={flow.close} />;
    case PANEL.REFUSED:
      return (
        <Message text={panel.message ?? ""} action={ASSIST_COPY.close} onAction={flow.close}>
          <p className="text-small text-muted-foreground">{ASSIST_COPY.fillYourself}</p>
        </Message>
      );
    case PANEL.UNAVAILABLE_NOW:
      return (
        <Message text={ASSIST_COPY.unavailable} action={ASSIST_COPY.close} onAction={flow.close}>
          <p className="text-small text-muted-foreground">{ASSIST_COPY.fillYourself}</p>
        </Message>
      );
    case PANEL.FAILED:
      return <Message text={ASSIST_COPY.failed} action={ASSIST_COPY.tryAgain} onAction={() => void flow.ask()} second={ASSIST_COPY.fillMyself} onSecond={onFillMyself} />;
    case PANEL.PHOTO_REFUSED:
      return <Message text={ASSIST_COPY.photoRefused} action={ASSIST_COPY.replacePhoto} onAction={onPhotos} />;
    case PANEL.NOTHING_USABLE:
      return <Message text={ASSIST_COPY.nothingUsable} action={ASSIST_COPY.tryAgain} onAction={() => void flow.ask()} />;
    case PANEL.PHOTOS_CHANGED:
      return <Message text={ASSIST_COPY.photosChanged} action={ASSIST_COPY.again} onAction={() => void flow.ask()} />;
    default:
      return null;
  }
}

/** Writing (ux.md W2): one status line, never per-field progress (Q24). */
function Writing({ photos, slow }: { photos: number; slow: boolean }) {
  return (
    <div role="status" className="space-y-2 rounded-field border border-border bg-muted/40 p-3">
      <div className="flex items-center gap-2">
        <Spinner />
        <p className="text-small font-medium text-foreground">{ASSIST_COPY.writing}</p>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={ASSIST_COPY.writing}>
        <div className="h-full w-1/2 animate-pulse rounded-full bg-primary motion-reduce:animate-none" />
      </div>
      <p className="text-small text-muted-foreground">{ASSIST_COPY.looking(photos)}</p>
      <p className="text-caption text-muted-foreground">{slow ? ASSIST_COPY.slow : ASSIST_COPY.usually}</p>
    </div>
  );
}

/**
 * "Write it for me" at the top of What it is (ux.md W1, W2): the notes, the button, the provider line and what the
 * last tap came to. The button keeps its look in every state and answers by explaining (R1); its tap is a busy
 * button while writing, never disabled. After a suggestion it folds to one line.
 */
export function AssistPanel({ flow, places, packOf, category, onGoToPhotos, onFillMyself }: { flow: AssistFlow; places: readonly HeardPlace[]; packOf: boolean; category?: string; onGoToPhotos: () => void; onFillMyself: () => void }) {
  const [reopened, setReopened] = useState(false);
  const { panel } = flow;
  const written = panel.kind === PANEL.DONE || (flow.result?.status === "written" && panel.kind === PANEL.IDLE);
  const folded = written && !reopened;
  const length = flow.notes.length;
  const line = countLine(flow.usage);
  // Numbers heard in a note are rows to check, in this box only; only Yes fills a field, and the form's save carries it (Q9).
  const fill: HeardFill = {
    price: (rupees) => flow.fillField("price", rupees),
    stock: (index, pieces) => flow.fillField(`stockLocations.${index}.quantity`, pieces),
    weightKg: (kilograms) => flow.fillField("weight", kilograms),
    pack: (count) => flow.fillField(`facts.${FACT.PACK_QUANTITY}`, count),
  };
  const heard = useHeardNumbers({ fill, places, packOf });
  // The notes box has a microphone: what is said lands after what is typed (voice-input Q7), and the box reads as typed words.
  const voice = useVoiceBox({
    orgId: flow.orgId,
    team: flow.team,
    online: flow.online,
    enabled: flow.enabled,
    box: VOICE_BOX.NOTES,
    productId: flow.productId,
    value: flow.notes,
    usage: flow.usage,
    ensure: flow.prepare,
    onWords: (text, numbers) => {
      flow.setNotes((typed) => appendWords(typed, text));
      heard.take(numbers);
      setReopened(true);
    },
  });
  const overLimit = length > NOTES_MAX_CHARS;
  // Numbers heard in a video's words come here as rows to check, as a note's do; only the shop's Yes fills a field (video-input D5).
  const { videoNumbers, giveVideoNumbers } = flow;
  useEffect(() => {
    if (!videoNumbers) return;
    heard.take(videoNumbers);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- handed over once
    giveVideoNumbers(null);
    setReopened(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per hand-over
  }, [videoNumbers]);

  return (
    <section aria-label={ASSIST_COPY.panel} className="space-y-3 rounded-card border border-border bg-card p-4" data-testid="assist-panel">
      {folded ? (
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="text-small font-medium text-foreground">{ASSIST_COPY.written}</span>
          <span aria-hidden className="text-muted-foreground">·</span>
          <Button type="button" variant="link" size="sm" className="h-auto min-h-10 p-0" onClick={() => setReopened(true)}>
            {ASSIST_COPY.again}
          </Button>
        </div>
      ) : (
        <>
          <h3 className="text-label font-semibold text-foreground">{ASSIST_COPY.title}</h3>
          <p className="text-small text-muted-foreground">{ASSIST_COPY.lead}</p>
          <div className="space-y-1">
            <VoiceBox
              voice={voice}
              value={flow.notes}
              onChange={flow.setNotes}
              label={ASSIST_COPY.lead}
              placeholder={ASSIST_COPY.notesPlaceholder}
              hint={
                <>
                  <p className="text-caption text-muted-foreground">{ASSIST_COPY.notesHint}</p>
                  {length >= NOTES_COUNTER_FROM && length <= NOTES_MAX_CHARS && <p className="text-caption text-muted-foreground">{ASSIST_COPY.counter(length, NOTES_MAX_CHARS)}</p>}
                </>
              }
            />
            <HeardNumbers state={heard} category={category} />
          </div>
          <Button
            type="button"
            className="w-full sm:w-auto"
            pending={flow.running}
            onClick={() => {
              if (voice.guardOthers()) return;
              if (overLimit) return voice.say(VOICE_COPY.shorten);
              setReopened(false);
              void flow.ask();
            }}
          >
            {ASSIST_COPY.button}
          </Button>
          {line && <p className="text-small text-muted-foreground">{line}</p>}
          {flow.countsAsAnother && <p className="text-small text-muted-foreground">{ASSIST_COPY.askingAgain}</p>}
          <p className="text-caption text-muted-foreground">{ASSIST_COPY.provider}</p>
        </>
      )}
      {panel.kind === PANEL.WRITING && <Writing photos={flow.photos().landed} slow={flow.slow} />}
      <Notice panel={panel} flow={flow} onPhotos={() => (voice.guardOthers() ? undefined : onGoToPhotos())} onFillMyself={onFillMyself} />
      {flow.result?.status === "written" && panel.kind !== PANEL.WRITING && (
        <div className="space-y-1">
          {flow.onSale && <p className="text-small text-muted-foreground">{ASSIST_COPY.onSale}</p>}
          {flow.photosWritten !== null && <p className="text-small text-muted-foreground">{ASSIST_COPY.writtenFrom(flow.photosWritten)}</p>}
          {flow.result.contactStripped && <p className="text-small text-muted-foreground">{ASSIST_COPY.stripped}</p>}
        </div>
      )}
    </section>
  );
}
