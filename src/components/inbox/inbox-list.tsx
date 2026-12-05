"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { LoadMore } from "@/components/shared/load-more";
import { ROUTES } from "@server/shared/routes";
import type { InboxTabNote } from "@server/channels/conversation-source.types";
import type { ConversationRowDTO, InboxFilter, InboxPlatform } from "@server/inbox/inbox-view.types";
import { ConversationRow } from "./conversation-row";
import { TabNotes } from "./tab-notes";
import { INBOX_COPY, PLATFORM_NAME } from "./inbox-copy";
import { useChangeFeed } from "./useChangeFeed";
import { useConversationList } from "./useConversationList";
import { useInboxSearch } from "./useInboxSearch";

interface InboxListProps {
  orgId: string;
  platform: InboxPlatform;
  filter: InboxFilter | undefined;
  /** The shop's @username on this platform, for the first-use line (Q28). */
  handle: string | null;
  /** The chat open beside the list (Q28), marked. */
  current?: string;
  initial: { rows: ConversationRowDTO[]; next: string | null; after: string; notes: InboxTabNote[] };
}

/**
 * A tab's conversations (R1, R2, R4a, R11): rows 30 at a time, search by name or handle, and live
 * changes from the feed held behind "N new" so nothing moves under the thumb (ux "Stale").
 */
export function InboxList({ orgId, platform, filter, handle, current, initial }: InboxListProps) {
  const router = useRouter();
  const list = useConversationList(orgId, platform, filter, initial);
  const [searchOpen, setSearchOpen] = useState(false);
  const [term, setTerm] = useState("");
  const search = useInboxSearch(orgId, platform, term);

  useChangeFeed(orgId, { after: initial.after }, (changes) => {
    list.applyChanges(changes.conversations);
    // The menu's count is the layout's: read again so it follows what changed (A1). Beside a thread
    // (Q28) a refresh would re-read the whole thread page each poll, so the count waits for navigation.
    if (changes.conversations.length > 0 && current === undefined) router.refresh();
  });

  const closeSearch = () => {
    setTerm("");
    setSearchOpen(false);
  };

  const rows = search.active ? (search.rows ?? []) : list.rows;

  return (
    <div className="flex flex-col gap-3">
      <TabNotes orgId={orgId} notes={initial.notes} />
      <div className="flex items-center gap-2">
        {searchOpen ? (
          <>
            <Input
              autoFocus
              type="search"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder={INBOX_COPY.searchPlaceholder}
              aria-label={INBOX_COPY.searchLabel}
              className="flex-1"
            />
            <Button variant="ghost" shape="icon" size="lg" onClick={closeSearch} aria-label={INBOX_COPY.searchClose}>
              <Icon name="close" size="md" />
            </Button>
          </>
        ) : (
          <Button variant="outline" size="lg" className="w-full justify-start text-muted-foreground" onClick={() => setSearchOpen(true)}>
            <Icon name="search" size="sm" />
            {INBOX_COPY.searchLabel}
          </Button>
        )}
      </div>

      {search.slow && <p role="status" className="text-small text-muted-foreground">{INBOX_COPY.stillSearching}</p>}

      {!search.active && list.pendingCount > 0 && (
        <div className="sticky top-2 z-10 flex justify-center">
          <Button size="sm" className="rounded-full shadow-raised" onClick={() => { void list.showNew(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
            {INBOX_COPY.newPill(list.pendingCount)}
          </Button>
        </div>
      )}

      {search.active && search.error ? (
        <ErrorState description={INBOX_COPY.loadError} />
      ) : search.active && search.rows && rows.length === 0 ? (
        <p className="py-6 text-center text-small text-muted-foreground">{INBOX_COPY.noMatches}</p>
      ) : !search.active && rows.length === 0 ? (
        filter ? (
          <EmptyState
            title={INBOX_COPY.emptyFilter[filter]}
            description=""
            action={{ label: INBOX_COPY.clearFilter, href: ROUTES.org.inbox(orgId, platform, "all") }}
          />
        ) : (
          <EmptyState title={INBOX_COPY.emptyConnectedTitle} description={handle ? INBOX_COPY.emptyConnectedBodyHandle(handle) : INBOX_COPY.emptyConnectedBody(PLATFORM_NAME[platform])} />
        )
      ) : (
        <ul className="flex flex-col">
          {rows.map((row) => (
            <li key={row.id}>
              <ConversationRow orgId={orgId} row={row} active={row.id === current} />
            </li>
          ))}
        </ul>
      )}

      {!search.active && (list.next || list.error) && (
        <LoadMore onMore={list.loadMore} done={!list.next} loading={list.loading} error={list.error} count={rows.length} noun={INBOX_COPY.rowsNoun} />
      )}
    </div>
  );
}
