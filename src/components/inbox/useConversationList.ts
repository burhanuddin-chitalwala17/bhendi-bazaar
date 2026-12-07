"use client";

import { useCallback, useRef, useState } from "react";
import type { ConversationRowDTO, InboxFilter, InboxPlatform } from "@server/inbox/inbox-view.types";
import { inboxApiClient } from "./inboxApiClient";

/** Whether a changed row belongs in this tab and filter. */
function fits(row: ConversationRowDTO, platform: InboxPlatform, filter: InboxFilter | undefined): boolean {
  if (row.platform !== platform) return false;
  if (filter === "needs-you") return row.needsYou;
  if (filter === "unread") return row.unread;
  if (filter === "auto") return row.autoAnswered;
  return true;
}

/**
 * One tab's rows: the server's first page, more on scroll, and changes from the feed. A row already
 * shown is updated where it stands; a new or moving one is counted into "N new" instead, so rows never
 * jump under the thumb (ux "Stale"). Show reads the first page again.
 */
export function useConversationList(
  orgId: string,
  platform: InboxPlatform,
  filter: InboxFilter | undefined,
  initial: { rows: ConversationRowDTO[]; next: string | null },
) {
  const [rows, setRows] = useState(initial.rows);
  const [next, setNext] = useState(initial.next);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const loadingRef = useRef(false);

  const loadMore = useCallback(async () => {
    if (!next || loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);
    try {
      const page = await inboxApiClient.list(orgId, { platform, filter, cursor: next });
      setRows((shown) => [...shown, ...page.rows.filter((row) => !shown.some((s) => s.id === row.id))]);
      setNext(page.next);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [orgId, platform, filter, next]);

  const shownRef = useRef(rows);
  shownRef.current = rows;

  const applyChanges = useCallback(
    (changed: ConversationRowDTO[]) => {
      const shown = shownRef.current;
      const fresh = new Set<string>();
      const updates = new Map<string, ConversationRowDTO>();
      for (const change of changed) {
        const row = shown.find((s) => s.id === change.id);
        // A row on screen changes where it stands, even one that no longer fits the filter; a new one waits.
        if (!row) {
          if (fits(change, platform, filter)) fresh.add(change.id);
        }
        // A new message from the person moves the row: that waits for Show, but its flags change now.
        // Judged on lastInboundAt, not the newest message, so a reply landing in the same poll cannot hide it.
        else if (change.lastInboundAt !== row.lastInboundAt) {
          fresh.add(row.id);
          updates.set(row.id, { ...change, lastMessageAt: row.lastMessageAt, lastInboundAt: row.lastInboundAt, preview: row.preview, lastMessageKind: row.lastMessageKind });
        } else updates.set(row.id, change);
      }
      if (updates.size > 0) setRows((current) => current.map((row) => updates.get(row.id) ?? row));
      if (fresh.size > 0) setPending((before) => new Set([...before, ...fresh]));
    },
    [platform, filter],
  );

  const showNew = useCallback(async () => {
    setError(null);
    try {
      const page = await inboxApiClient.list(orgId, { platform, filter });
      setRows(page.rows);
      setNext(page.next);
      setPending(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [orgId, platform, filter]);

  return { rows, next, loading, error, loadMore, applyChanges, pendingCount: pending.size, showNew };
}
