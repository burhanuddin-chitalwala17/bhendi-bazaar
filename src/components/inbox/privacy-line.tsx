"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { PRIVACY_COPY } from "./inbox-copy";
import { PrivacyLog } from "./privacy-log";

/** The small "🔒 Private to your shop" line and its sheet (ux journey 8; never a banner, ux-patterns §9). */
export function PrivacyLine({ orgId }: { orgId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <HandoffSheet
      open={open}
      onOpenChange={setOpen}
      wide={HANDOFF_WIDE.POPOVER}
      title={PRIVACY_COPY.title}
      closeLabel={PRIVACY_COPY.close}
      trigger={
        <Button variant="link" size="sm" className="h-auto self-start p-0 text-muted-foreground">
          {PRIVACY_COPY.line}
        </Button>
      }
    >
      <ul className="flex list-disc flex-col gap-2 pl-5 text-small">
        {PRIVACY_COPY.points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
      <h3 className="pt-2 text-small font-semibold">{PRIVACY_COPY.whoOpened}</h3>
      <PrivacyLog orgId={orgId} enabled={open} />
    </HandoffSheet>
  );
}
