"use client";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ASSIST_COPY } from "@/components/shared/forms/product/assist-copy";
import { SUGGEST_COPY } from "./chat-copy";
import { PANEL, type PanelState } from "@/components/shared/forms/product/assist-panel";

interface Props {
  panel: PanelState;
  /** The automatic try about to be made after a failure, and how many there are in all. */
  retrying?: { attempt: number; of: number } | null;
  slow: boolean;
  photos: number;
  onTryAgain: () => void;
  onFillMyself: () => void;
  onReplacePhoto: () => void;
}

function Reply({ children, actions }: { children: string; actions?: Array<{ label: string; run: () => void; ghost?: boolean }> }) {
  return (
    <div role="status" className="space-y-3 rounded-card border border-border bg-muted/40 p-4">
      <p className="text-body text-foreground">{children}</p>
      {actions && (
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <Button key={a.label} type="button" size="sm" variant={a.ghost ? "ghost" : "outline"} className="min-h-10" onClick={a.run}>{a.label}</Button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * What the chat says while a suggestion is written and when it could not be (listing-chat C3): ai-listing-assist's own lines
 * as chat replies. Questions never need the model, so every failure ends with a way on.
 */
export function SuggestStatus({ panel, retrying = null, slow, photos, onTryAgain, onFillMyself, onReplacePhoto }: Props) {
  const fill = { label: ASSIST_COPY.fillMyself, run: onFillMyself, ghost: true };
  const again = { label: ASSIST_COPY.tryAgain, run: onTryAgain };
  if (retrying) {
    return (
      <div role="status" className="flex items-center gap-2 rounded-card border border-border bg-muted/40 p-4">
        <Spinner />
        <p className="text-body text-foreground">{SUGGEST_COPY.retrying(retrying.attempt, retrying.of)}</p>
      </div>
    );
  }
  switch (panel.kind) {
    case PANEL.WRITING:
      return (
        <div role="status" className="space-y-2 rounded-card border border-border bg-muted/40 p-4">
          <div className="flex items-center gap-2">
            <Spinner />
            <p className="text-body font-medium text-foreground">{ASSIST_COPY.writing}</p>
          </div>
          <p className="text-small text-muted-foreground">{ASSIST_COPY.looking(photos)}</p>
          {slow && <p className="text-small text-muted-foreground">{ASSIST_COPY.slow}</p>}
        </div>
      );
    case PANEL.FAILED:
      return <Reply actions={[again, fill]}>{ASSIST_COPY.failed}</Reply>;
    case PANEL.NOTHING_USABLE:
      return <Reply actions={[again, fill]}>{ASSIST_COPY.nothingUsable}</Reply>;
    case PANEL.PHOTO_REFUSED:
      return <Reply actions={[{ label: ASSIST_COPY.replacePhoto, run: onReplacePhoto }]}>{ASSIST_COPY.photoRefused}</Reply>;
    case PANEL.PHOTOS_CHANGED:
      return <Reply actions={[{ label: ASSIST_COPY.again, run: onTryAgain }]}>{ASSIST_COPY.photosChanged}</Reply>;
    // Refused or paused: the sheet says why in ai-listing-assist's words; the chat goes on with what it never needs the model for.
    case PANEL.REFUSED:
    case PANEL.UNAVAILABLE_NOW:
      return (
        <>
          <Reply>{panel.kind === PANEL.REFUSED ? (panel.message ?? ASSIST_COPY.unavailable) : ASSIST_COPY.unavailable}</Reply>
          <Reply>{SUGGEST_COPY.meanwhile}</Reply>
        </>
      );
    default:
      return null;
  }
}
