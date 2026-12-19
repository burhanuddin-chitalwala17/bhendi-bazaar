"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useShopPlan } from "@/components/subscriptions/plan-context";
import { fixForWarnings, type CaptureWarning } from "@server/catalog/capture-checks";
import type { AvailableTool } from "@server/content/enhancement.types";
import { MEDIA_COPY } from "./media-copy";

/**
 * A photo failed a capture check. Advisory, not a refusal (spec R8): the photo is already in the
 * gallery and saving is never blocked, so the banner offers to take it out or to keep it and hush.
 *
 * And, where a tool actually fixes what was found, to improve it right here (image-enhancement
 * spec R6) — a warning that only diagnoses leaves the org member with a problem and no next step.
 * A blurred photo offers nothing, because nothing un-blurs one.
 */
export function CaptureBanner({
  warnings,
  onRemove,
  onKeep,
  onImprove,
}: {
  warnings: CaptureWarning[];
  onRemove: () => void;
  onKeep: () => void;
  /** Opens the improve sheet on the tool that answers the warning. Absent where none is offered. */
  onImprove?: (tool: AvailableTool) => void;
}) {
  const fix = fixForWarnings(warnings);
  return (
    <Alert className="border-warning/40 [&>svg]:text-warning">
      <Icon name="warning" tone="warning" />
      <AlertTitle className="text-warning">{MEDIA_COPY.rows.worthALook}</AlertTitle>
      <AlertDescription>
        <ul className="list-disc pl-4 text-muted-foreground">
          {warnings.map((warning) => (
            <li key={warning.check}>{warning.message}</li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          {fix && onImprove && (
            <Button type="button" size="lg" onClick={() => onImprove(fix)}>
              <ImproveIcon /> {MEDIA_COPY.rows.improve}
            </Button>
          )}
          <Button type="button" variant="outline" size="lg" onClick={onRemove}>
            <Icon name="close" /> {MEDIA_COPY.rows.remove}
          </Button>
          <Button type="button" variant="ghost" size="lg" onClick={onKeep}>
            {MEDIA_COPY.rows.keepAnyway}
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}

/** Improve's mark: a lock while Image enhancement is off, so the button says it before the tap (feature-access Q20). */
export function ImproveIcon() {
  const { features } = useShopPlan();
  return <Icon name={features.imageEnhancement ? "enhance" : "lock"} />;
}
