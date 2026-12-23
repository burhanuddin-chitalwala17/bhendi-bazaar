"use client";

import { Button } from "@/components/ui/button";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { REMOVE_DRAFT_COPY } from "./draft-copy";

/** "Remove this draft?" (ux.md S5), over the list or a draft's own page. The refusal shows in the sheet, with Close. */
export function RemoveDraftSheet({
  open,
  onOpenChange,
  onRemove,
  busy,
  error,
  refused,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRemove: () => void;
  busy: boolean;
  /** "Couldn't remove it just now. Try again." */
  error: string | null;
  /** "This was put on sale, so it can't be removed…": there is nothing to retry. */
  refused: string | null;
}) {
  return (
    <HandoffSheet
      open={open}
      onOpenChange={onOpenChange}
      title={REMOVE_DRAFT_COPY.title}
      description={refused ?? REMOVE_DRAFT_COPY.body}
      closeLabel={REMOVE_DRAFT_COPY.close}
      wide={HANDOFF_WIDE.SIDE}
    >
      {error && <p role="alert" className="text-small text-destructive">{error}</p>}
      <div className="flex flex-col gap-2 md:flex-row-reverse">
        {refused ? (
          <Button type="button" size="lg" className="min-h-10" onClick={() => onOpenChange(false)}>
            {REMOVE_DRAFT_COPY.close}
          </Button>
        ) : (
          <>
            <Button type="button" variant="destructive" size="lg" className="min-h-10" pending={busy} onClick={onRemove}>
              {REMOVE_DRAFT_COPY.confirm}
            </Button>
            <Button type="button" variant="outline" size="lg" className="min-h-10" onClick={() => onOpenChange(false)}>
              {REMOVE_DRAFT_COPY.keep}
            </Button>
          </>
        )}
      </div>
    </HandoffSheet>
  );
}
