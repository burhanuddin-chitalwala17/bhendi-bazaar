"use client";

import { Button } from "@/components/ui/button";
import { DRAFT_NOTICE_COPY_V2 } from "./draft-copy";
import { DRAFT_GONE, type DraftGone } from "./useDraftAutosave";

/** What a draft changed elsewhere says above the steps: a conflict's words, and a draft removed or put on sale on another device (listing-drafts ux.md S2). */
export function FormNotices({
  notice,
  gone,
  onOpenProduct,
  onBackToDrafts,
}: {
  notice: string | null;
  gone: { why: DraftGone; message: string } | null;
  onOpenProduct: () => void;
  onBackToDrafts: () => void;
}) {
  return (
    <>
      {notice && (
        <p role="status" className="rounded-card border border-warning/40 bg-warning/10 p-3 text-sm text-foreground">
          {notice}
        </p>
      )}
      {gone && (
        <div role="alert" className="flex flex-col gap-2 rounded-card border border-warning/40 bg-warning/10 p-3 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>{gone.message}</span>
          <Button type="button" size="sm" variant="outline" onClick={gone.why === DRAFT_GONE.ON_SALE ? onOpenProduct : onBackToDrafts}>
            {gone.why === DRAFT_GONE.ON_SALE ? DRAFT_NOTICE_COPY_V2.openProduct : DRAFT_NOTICE_COPY_V2.backToDrafts}
          </Button>
        </div>
      )}
    </>
  );
}
