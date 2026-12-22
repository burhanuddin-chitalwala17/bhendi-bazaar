"use client";

import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/shared/overlays/form-dialog";
import { BROWSER, browserOf } from "./voice-recorder";
import { VOICE_COPY } from "./voice-copy";

interface Props {
  open: boolean;
  /** The microphone was asked for again and is still blocked: the first line says so (V5 Retryable error). */
  still: boolean;
  onTryAgain: () => void;
  onTypeInstead: () => void;
  /** For a test; the browser's own string otherwise. */
  userAgent?: string;
}

/**
 * "Allow the microphone" (voice-input V5, D8): how to allow it in the person's own browser, and that typing still works. A
 * bottom sheet on a phone, a centred dialog from `md` (`FormDialog`). No server call is made from here.
 */
export function AllowMicrophone({ open, still, onTryAgain, onTypeInstead, userAgent }: Props) {
  const kind = browserOf(userAgent ?? (typeof navigator === "undefined" ? "" : navigator.userAgent));
  const steps = kind === BROWSER.CHROME ? VOICE_COPY.stepsChrome : kind === BROWSER.SAFARI ? VOICE_COPY.stepsSafari : VOICE_COPY.stepsOther;
  return (
    <FormDialog open={open} onOpenChange={(next) => !next && onTypeInstead()} title={VOICE_COPY.allowTitle}>
      <div className="space-y-3">
        {still ? <p role="status" className="text-small font-medium text-destructive">{VOICE_COPY.stillBlocked}</p> : <p className="text-body text-foreground">{VOICE_COPY.blocked}</p>}
        <p className="text-body text-foreground">{steps}</p>
        <p className="text-small text-muted-foreground">{VOICE_COPY.stillTyping}</p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="min-h-11" onClick={onTypeInstead}>{VOICE_COPY.typeInstead}</Button>
          <Button type="button" className="min-h-11" onClick={onTryAgain}>{VOICE_COPY.tryAgain}</Button>
        </div>
      </div>
    </FormDialog>
  );
}
