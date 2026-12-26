"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { FormDialog } from "@/components/shared/overlays/form-dialog";
import { BROWSER, browserOf } from "@/components/listing/voice/voice-recorder";
import { PICK } from "./useVideoPick";
import { VIDEO_PROBLEM, clockOf, megabytesOf } from "./video-checks";
import { VIDEO_COPY } from "./video-copy";
import type { VideoAdd } from "./useVideoAdd";

/** Record needs a camera app to hand the file back: a phone or a tablet, not a computer (D2 Phone / desktop). */
/** Where the browser tells us the camera is blocked for the site; most cannot say, and then the camera app asks for itself. */
async function cameraIsBlocked(): Promise<boolean> {
  try {
    const status = await navigator.permissions?.query({ name: "camera" as PermissionName });
    return status?.state === "denied";
  } catch {
    return false;
  }
}

const canRecord = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

/**
 * "A short video" (video-input D2): record or pick, the checks on the phone, the preview with its length and data, the shown-to-buyers
 * switch and Use this video. A bottom sheet on a phone, a centred dialog from `md` (`FormDialog`). Nothing is sent from here.
 */
export function VideoSheet({ add, counts }: { add: VideoAdd; counts: boolean }) {
  const recordInput = useRef<HTMLInputElement>(null);
  const pickInput = useRef<HTMLInputElement>(null);
  const { state } = add.pick;
  const picked = state.picked;
  const [preview, setPreview] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const startRecording = async () => {
    if (await cameraIsBlocked()) return setBlocked(true);
    setBlocked(false);
    recordInput.current?.click();
  };
  const kind = browserOf(typeof navigator === "undefined" ? "" : navigator.userAgent);
  const cameraSteps = kind === BROWSER.CHROME ? VIDEO_COPY.sheet.cameraStepsChrome : kind === BROWSER.SAFARI ? VIDEO_COPY.sheet.cameraStepsSafari : VIDEO_COPY.sheet.cameraStepsOther;
  const pickedFile = picked?.file ?? null;
  useEffect(() => {
    if (!pickedFile) return;
    const url = URL.createObjectURL(pickedFile);
    // A preview link is made and let go with the picked file, which only an effect can pair.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreview(null);
    };
  }, [pickedFile]);
  const take = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length > 0) add.choose(files);
  };
  const record = canRecord();
  const problemWords =
    state.problem === VIDEO_PROBLEM.NOT_VIDEO
      ? VIDEO_COPY.sheet.notVideo
      : state.problem === VIDEO_PROBLEM.TOO_BIG
        ? VIDEO_COPY.sheet.tooBig(megabytesOf(state.problemBytes ?? 0))
        : state.problem === VIDEO_PROBLEM.TOO_LONG
          ? VIDEO_COPY.sheet.tooLong(clockOf(state.problemMs ?? 0))
          : null;
  const showChoices = state.phase === PICK.IDLE || state.phase === PICK.PROBLEM || state.phase === PICK.UNREADABLE;

  return (
    <FormDialog open={add.open} onOpenChange={(next) => !next && add.close()} title={VIDEO_COPY.sheet.title} className="overflow-y-auto">
      <div className="space-y-4 p-4 md:p-0">
        <input ref={recordInput} type="file" accept="video/*" capture="environment" className="hidden" data-testid="video-record-input" onChange={take} />
        <input ref={pickInput} type="file" accept="video/*" multiple className="hidden" data-testid="video-pick-input" onChange={take} />
        {state.phase !== PICK.READY && <p className="text-body text-foreground">{VIDEO_COPY.sheet.lead}</p>}

        {state.phase === PICK.CHECKING && (
          <p role="status" className="flex items-center gap-2 text-small text-muted-foreground">
            <Spinner />
            {VIDEO_COPY.sheet.checking}
          </p>
        )}
        {problemWords && <p role="alert" className="text-small text-destructive">{problemWords}</p>}
        {state.phase === PICK.UNREADABLE && (
          <div role="alert" className="space-y-2">
            <p className="text-small text-destructive">{VIDEO_COPY.sheet.couldNotOpen}</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void add.pick.again()}>{VIDEO_COPY.sheet.tryAgain}</Button>
          </div>
        )}
        {blocked && (
          <div role="alert" className="space-y-1 rounded-field border border-border bg-muted/40 p-3">
            <p className="text-small font-medium text-foreground">{VIDEO_COPY.sheet.cameraBlocked}</p>
            <p className="text-small text-muted-foreground">{cameraSteps}</p>
          </div>
        )}
        {state.several && <p role="status" className="text-small text-muted-foreground">{VIDEO_COPY.sheet.oneAtATime}</p>}

        {showChoices && (
          <div className="flex flex-col gap-2">
            {record && <Button type="button" className="min-h-11" onClick={() => void startRecording()}>{VIDEO_COPY.sheet.record}</Button>}
            <Button type="button" variant={record ? "outline" : "default"} className="min-h-11" onClick={() => pickInput.current?.click()}>
              {record ? VIDEO_COPY.sheet.pickFromPhone : VIDEO_COPY.sheet.pickAVideo}
            </Button>
          </div>
        )}

        {picked && (
          <>
            <div className="space-y-2">
              <video src={preview ?? undefined} controls playsInline preload="metadata" className="aspect-video w-full rounded-field bg-muted" />
              <p className="text-small font-medium text-foreground">{VIDEO_COPY.sheet.yourVideo(clockOf(picked.durationMs))}</p>
              <div className="flex flex-wrap gap-2">
                {record && <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => void startRecording()}>{VIDEO_COPY.sheet.recordAgain}</Button>}
                <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => pickInput.current?.click()}>{VIDEO_COPY.sheet.pickAnother}</Button>
              </div>
            </div>
            <p className="text-small text-muted-foreground">{picked.willShrink ? VIDEO_COPY.sheet.data(picked.megabytes) : VIDEO_COPY.sheet.dataOwn(picked.megabytes)}</p>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="video-show-to-buyers" className="text-label font-semibold text-foreground">{VIDEO_COPY.sheet.showToBuyers}</label>
                <Switch id="video-show-to-buyers" checked={add.showToBuyers} onCheckedChange={add.setShowToBuyers} />
              </div>
              <p className="text-caption text-muted-foreground">{add.showToBuyers ? VIDEO_COPY.sheet.showOn : VIDEO_COPY.sheet.showOff}</p>
            </div>
            <p className="text-caption text-muted-foreground">
              {VIDEO_COPY.sheet.provider}
              {counts && add.usage ? ` ${VIDEO_COPY.sheet.providerCounts(add.usage.dailyLimit)}` : ""}
            </p>
          </>
        )}

        {add.sheetNote && <p role="alert" className="rounded-field border border-border bg-muted/40 p-3 text-small text-foreground">{add.sheetNote}</p>}
        {picked && (
          <Button type="button" pending={add.working} className="min-h-11 w-full" onClick={add.use}>
            {add.working && <Spinner />}
            {add.working ? VIDEO_COPY.line.making : VIDEO_COPY.sheet.useIt}
          </Button>
        )}
      </div>
    </FormDialog>
  );
}
