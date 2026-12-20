"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/shared/overlays/form-dialog";
import { toast } from "sonner";
import { ApiError } from "@/lib/api-error";
import { BATCH_STATE, type ListingBatchDTO } from "@server/listing/bulk/batch.types";
import { batchApiClient } from "./batchApiClient";
import { BULK_COPY } from "./bulk-copy";
import { ROW_STATE } from "@server/listing/bulk/batch.types";

interface Props {
  orgId: string;
  /** Null before a batch exists: nothing to close. */
  batch: ListingBatchDTO | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Photos still going up on this phone stop with the batch. */
  uploading: boolean;
  onClosed: () => void;
  takeSeconds?: () => number;
  giveSeconds?: (n: number) => void;
}

/** B8 "Close this batch?": words by what the batch holds, one confirm, the batch's drafts always kept (R13). */
export function CloseBatchSheet({ orgId, batch, open, onOpenChange, uploading, onClosed, takeSeconds, giveSeconds }: Props) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!batch) return null;
  const drafts = batch.rows.filter((row) => row.state !== ROW_STATE.UNMADE && row.state !== ROW_STATE.REMOVED).length;
  const making = batch.state === BATCH_STATE.MAKING;
  const lead = drafts === 0 && !making ? BULK_COPY.close.noDrafts : BULK_COPY.close.withDrafts(drafts);

  const close = async () => {
    setBusy(true);
    setFailed(false);
    const taken = takeSeconds?.() ?? 0;
    try {
      await batchApiClient.close(orgId, batch.id, taken);
      toast.success(BULK_COPY.close.closed);
      onOpenChange(false);
      onClosed();
    } catch (error) {
      giveSeconds?.(taken);
      // Already closed on another device is the same result (B8 Stale).
      if (error instanceof ApiError && error.status === 404) {
        toast.success(BULK_COPY.close.closed);
        onOpenChange(false);
        onClosed();
      } else setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }} title={BULK_COPY.close.title} description={drafts === 0 && !making ? undefined : lead}>
      <div className="space-y-3">
        {drafts === 0 && !making && <p className="text-small text-muted-foreground">{BULK_COPY.close.noDrafts}</p>}
        {(uploading || making) && <p className="text-small text-muted-foreground">{BULK_COPY.close.inFlight}</p>}
        {failed && <p role="alert" className="text-small text-destructive">{BULK_COPY.close.failed}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{BULK_COPY.close.keep}</Button>
          <Button type="button" pending={busy} onClick={() => void close()}>{failed ? BULK_COPY.close.tryAgain : BULK_COPY.close.confirm}</Button>
        </div>
      </div>
    </FormDialog>
  );
}
