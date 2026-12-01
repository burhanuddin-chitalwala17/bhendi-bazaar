"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import type { ConversationRowDTO } from "@server/inbox/inbox-view.types";
import { CONVERSATION_KIND } from "@server/inbox/inbox.types";
import { PLATFORM_NAME, THREAD_COPY } from "./inbox-copy";
import { personOf } from "./inbox-format";

/** The thread's ⓘ (ux "Details panel"): who the person is and where they wrote from (R2). */
export function DetailsSheet({ conversation }: { conversation: ConversationRowDTO }) {
  const [open, setOpen] = useState(false);
  const rows: Array<[string, string | null]> = [
    [THREAD_COPY.person, personOf(conversation)],
    [THREAD_COPY.handle, conversation.personHandle ? `@${conversation.personHandle}` : null],
    [THREAD_COPY.phone, conversation.personPhone],
    [THREAD_COPY.platform, PLATFORM_NAME[conversation.platform]],
  ];
  return (
    <HandoffSheet
      open={open}
      onOpenChange={setOpen}
      wide={HANDOFF_WIDE.SIDE}
      title={THREAD_COPY.details}
      closeLabel={THREAD_COPY.detailsClose}
      trigger={
        <Button variant="ghost" shape="icon" size="lg" aria-label={THREAD_COPY.details}>
          <Icon name="info" size="md" />
        </Button>
      }
    >
      <dl className="flex flex-col gap-2 text-small">
        {rows.flatMap(([label, value]) =>
          value
            ? [
                <div key={label} className="flex gap-4">
                  <dt className="w-20 shrink-0 text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 break-words">{value}</dd>
                </div>,
              ]
            : [],
        )}
      </dl>
      {conversation.kind === CONVERSATION_KIND.COMMENT && <p className="text-small text-muted-foreground">{THREAD_COPY.comment}</p>}
    </HandoffSheet>
  );
}
