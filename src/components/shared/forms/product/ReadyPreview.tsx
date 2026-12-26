"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { TaskDialog } from "@/components/shared/overlays/task-dialog";
import { useIsDesktopUp } from "@/hooks/core/useMediaQuery";
import { PREVIEW_COPY, READY_CARD_COPY } from "@/components/channel/sell-places-copy";

interface Content {
  /** Take the shop to the form: its step for what they change. Absent in the side panel, which stands beside the form. */
  onEdit?: () => void;
  /** The buyer preview. */
  preview: ReactNode;
  /** "Where it will sell". */
  places: ReactNode;
  /** "Showing what's saved" on a draft, "Not saved yet — …" on a product with unsaved changes, nothing when they agree. */
  note: string | null;
  unchecked: number;
}

interface Props extends Content {
  open: boolean;
  onClose: () => void;
  /** The sticky primary; absent on a product already on sale, whose sale is not this screen's act. */
  where?: string;
  busy?: boolean;
  onPut?: () => void;
  /** What a failed sale says, under the primary. */
  failure?: ReactNode;
}

/** What the preview says, in one place for both surfaces: the dialog below `lg:` and the panel from it (sale-preview Q1, Q47). */
function PreviewBody({ onEdit, preview, places, note, unchecked }: Content) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {note ? <p className="text-small text-muted-foreground" role="status">{note}</p> : <span />}
        {onEdit && <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={onEdit}>{PREVIEW_COPY.edit}</Button>}
      </div>
      {unchecked > 0 && <p className="text-small text-foreground">{READY_CARD_COPY.unchecked(unchecked)}</p>}
      {preview}
      {places}
    </>
  );
}

/**
 * The preview (sale-preview P2) below `lg:`: the product as buyers will see it, then where it will sell, with the primary
 * pinned below. From `lg:` the panel stands instead, so the dialog never opens there.
 */
export function ReadyPreview({ open, onClose, onEdit, preview, places, note, unchecked, where, busy = false, onPut, failure }: Props) {
  const desktop = useIsDesktopUp();
  return (
    <TaskDialog open={open && !desktop} onOpenChange={(next) => !next && onClose()} title={PREVIEW_COPY.title}>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
        <PreviewBody onEdit={onEdit} preview={preview} places={places} note={note} unchecked={unchecked} />
      </div>
      {failure}
      {onPut && where && (
        <Button type="button" className="h-auto min-h-11 w-full shrink-0 whitespace-normal" pending={busy} onClick={onPut}>
          {READY_CARD_COPY.putOnSaleTo(where)}
        </Button>
      )}
    </TaskDialog>
  );
}

/**
 * The same preview as a live panel beside the form or the chat, from `lg:` (sale-preview Q1, Q47). It is there without being
 * opened, so it has no Edit (the form is beside it) and no primary (the pinned footer is the form's one).
 */
export function PreviewPanel({ label, className, clearsTabs = false, ...content }: Omit<Content, "onEdit"> & { label: string; className: string; clearsTabs?: boolean }) {
  // Mounted only on a desktop, so the phone's page holds nothing twice (no second list of places, no second sheet).
  if (!useIsDesktopUp()) return null;
  return (
    <aside aria-label={label} className={cn("hidden lg:block", className)}>
      <div className={cn("space-y-4 lg:sticky lg:top-pagebar lg:max-h-screen lg:overflow-y-auto lg:pb-24", clearsTabs ? "lg:pt-14" : "lg:pt-4")}>
        <h2 className="text-title font-semibold text-foreground">{PREVIEW_COPY.title}</h2>
        <PreviewBody {...content} />
      </div>
    </aside>
  );
}
