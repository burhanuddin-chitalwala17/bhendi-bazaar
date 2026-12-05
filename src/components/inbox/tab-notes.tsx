"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TurnOnRepliesSheet } from "@/components/channel/turn-on-replies-sheet";
import { INBOX_TAB_NOTE, type InboxTabNote } from "@server/channels/conversation-source.types";
import { INBOX_COPY } from "./inbox-copy";

interface TabNotesProps {
  orgId: string;
  notes: readonly InboxTabNote[];
}

/** What a tab says about its account above the list (inbox-instagram D6; ux journey 5). Comments still arrive, so the list stays. */
export function TabNotes({ orgId, notes }: TabNotesProps) {
  if (!notes.includes(INBOX_TAB_NOTE.MESSAGES_OFF)) return null;
  return (
    <Alert role="status" className="flex flex-col gap-2 border-warning/40 bg-warning/10 md:flex-row md:items-center md:justify-between">
      <AlertDescription className="font-medium">{INBOX_COPY.tabNote.messagesOff}</AlertDescription>
      <TurnOnRepliesSheet
        orgId={orgId}
        trigger={
          <Button variant="outline" size="sm" className="w-full md:w-auto">
            {INBOX_COPY.tabNote.showMeHow}
          </Button>
        }
      />
    </Alert>
  );
}
