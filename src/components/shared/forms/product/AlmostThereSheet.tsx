"use client";

import { Button } from "@/components/ui/button";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { PUT_ON_SALE_REASON, type PutOnSaleReason, type SaleItem } from "@server/catalog/product-draft.types";
import { PUT_ON_SALE_COPY } from "./draft-copy";

/**
 * "Almost there" (ux.md S3): what Put on sale still lacks, one line each with the step it sits on and why. The form
 * behind has already opened the first missing step. A hint the server could not know (no pickup address) arrives as `reason`.
 */
export function AlmostThereSheet({
  open,
  missing,
  reason,
  onGoTo,
  onKeep,
}: {
  open: boolean;
  missing: readonly SaleItem[];
  reason?: PutOnSaleReason;
  /** Closes the sheet and focuses the first item's field. */
  onGoTo: (item: SaleItem) => void;
  onKeep: () => void;
}) {
  const first = missing[0];
  return (
    <HandoffSheet
      open={open}
      onOpenChange={(next) => !next && onKeep()}
      title={PUT_ON_SALE_COPY.sheetTitle}
      description={PUT_ON_SALE_COPY.sheetBody(missing.length)}
      closeLabel={PUT_ON_SALE_COPY.closeSheet}
      wide={HANDOFF_WIDE.SIDE}
    >
      <ul className="space-y-2" aria-label={PUT_ON_SALE_COPY.sheetTitle}>
        {missing.map((item) => (
          <li key={item} className="text-small">
            <span className="font-medium text-foreground">{PUT_ON_SALE_COPY.item[item]}</span>
            <span className="text-muted-foreground"> · {item === "stock" && reason === PUT_ON_SALE_REASON.NO_PICKUP_ADDRESS ? PUT_ON_SALE_COPY.noAddressHint : PUT_ON_SALE_COPY.hint[item]}</span>
          </li>
        ))}
      </ul>
      <p className="text-caption text-muted-foreground">{PUT_ON_SALE_COPY.sheetFooter}</p>
      <div className="flex flex-col gap-2 md:flex-row-reverse">
        {first && (
          <Button type="button" size="lg" className="min-h-10" onClick={() => onGoTo(first)}>
            {PUT_ON_SALE_COPY.goTo(PUT_ON_SALE_COPY.item[first])}
          </Button>
        )}
        <Button type="button" variant="outline" size="lg" className="min-h-10" onClick={onKeep}>
          {PUT_ON_SALE_COPY.keepDraft}
        </Button>
      </div>
    </HandoffSheet>
  );
}

/** "You're offline…" (ux.md S2 Retryable, Q16): Put on sale waits with this screen open; Cancel, or leaving, ends it. */
export function OfflineSaleSheet({ open, onCancel }: { open: boolean; onCancel: () => void }) {
  return (
    <HandoffSheet
      open={open}
      onOpenChange={(next) => !next && onCancel()}
      title={PUT_ON_SALE_COPY.offlineTitle}
      description={PUT_ON_SALE_COPY.offline}
      closeLabel={PUT_ON_SALE_COPY.closeSheet}
      wide={HANDOFF_WIDE.SIDE}
    >
      <Button type="button" variant="outline" size="lg" className="min-h-10" onClick={onCancel}>
        {PUT_ON_SALE_COPY.cancel}
      </Button>
    </HandoffSheet>
  );
}
