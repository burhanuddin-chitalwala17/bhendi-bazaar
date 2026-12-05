"use client";

import { Button } from "@/components/ui/button";
import { AUDIENCE_COPY, CONTACT_COPY } from "./audience-copy";
import { useShowNumber } from "./useShowNumber";

/** "•••• 4321 · Show" → the full number, and "Views are recorded." (ux.md journey 5, A5). */
export function ShowNumber({ orgId, contactId, last4 }: { orgId: string; contactId: string; last4: string }) {
  const { show, showing, phone } = useShowNumber(orgId, contactId);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3">
        <span className="text-body font-semibold tabular-nums">{phone ?? AUDIENCE_COPY.masked(last4)}</span>
        {!phone && (
          <Button variant="outline" size="sm" className="min-h-10" pending={showing} onClick={() => void show()}>
            {CONTACT_COPY.show}
          </Button>
        )}
      </div>
      <p className="text-small text-muted-foreground">{CONTACT_COPY.viewsRecorded}</p>
    </div>
  );
}
