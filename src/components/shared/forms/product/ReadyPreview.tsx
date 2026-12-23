"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { TaskDialog } from "@/components/shared/overlays/task-dialog";
import { PREVIEW_COPY, READY_CARD_COPY } from "@/components/channel/sell-places-copy";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Take the shop to the form: its step for what they change. */
  onEdit: () => void;
  /** The buyer preview, fed what is saved (D9). */
  preview: ReactNode;
  /** "Where it will sell". */
  places: ReactNode;
  /** "Showing what's saved" on a draft, "Not saved yet — …" on a product with unsaved changes, nothing when they agree. */
  note: string | null;
  unchecked: number;
  /** The sticky primary; absent on a product already on sale, whose sale is not this screen's act. */
  where?: string;
  busy?: boolean;
  onPut?: () => void;
  /** What a failed sale says, under the primary. */
  failure?: ReactNode;
}

/** The preview (sale-preview P2): the product as buyers will see it, then where it will sell, with the primary pinned below. */
export function ReadyPreview({ open, onClose, onEdit, preview, places, note, unchecked, where, busy = false, onPut, failure }: Props) {
  return (
    <TaskDialog open={open} onOpenChange={(next) => !next && onClose()} title={PREVIEW_COPY.title}>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {note ? <p className="text-small text-muted-foreground" role="status">{note}</p> : <span />}
          <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={onEdit}>{PREVIEW_COPY.edit}</Button>
        </div>
        {unchecked > 0 && <p className="text-small text-foreground">{READY_CARD_COPY.unchecked(unchecked)}</p>}
        {preview}
        {places}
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
