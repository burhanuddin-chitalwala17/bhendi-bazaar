"use client";

import { useEffect, useRef } from "react";
import type { InboxChangesDTO } from "@server/inbox/inbox-view.types";
import { inboxApiClient } from "./inboxApiClient";

/** How often an open inbox asks what changed (D11); a hidden tab does not ask. */
export const FEED_INTERVAL_MS = 5_000;

/**
 * Polls the change feed from the cursors the page was read with (D11) and hands each batch on.
 * Only while the tab is visible; a failed poll is skipped, the next one asks again from the same cursor.
 */
export function useChangeFeed(
  orgId: string,
  start: { after: string; conversationId?: string; messagesAfter?: string | null },
  onChanges: (changes: InboxChangesDTO) => void,
) {
  const cursors = useRef({ after: start.after, messagesAfter: start.messagesAfter ?? undefined });
  const handler = useRef(onChanges);
  handler.current = onChanges;
  const { conversationId } = start;

  useEffect(() => {
    let busy = false;
    const poll = async () => {
      if (busy || (typeof document !== "undefined" && document.visibilityState === "hidden")) return;
      busy = true;
      try {
        const changes = await inboxApiClient.changes(orgId, { ...cursors.current, conversationId });
        if (changes) {
          cursors.current = { after: changes.after, messagesAfter: changes.messagesAfter ?? undefined };
          handler.current(changes);
        }
      } catch {
        // The next poll asks again from the same cursor: nothing is skipped.
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(poll, FEED_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [orgId, conversationId]);
}
