"use client";

import type { ReactNode } from "react";
import { PageTabs } from "@/components/shared/page-tabs";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { SkeletonRows } from "@/components/shared/states/skeletons";
import { ROUTES } from "@server/shared/routes";
import { INBOX_FILTER, type ConversationPageDTO, type InboxCountsDTO, type InboxPlatform, type InboxTabDTO } from "@server/inbox/inbox-view.types";
import { INBOX_COPY, PLATFORM_NAME } from "./inbox-copy";
import { InboxList } from "./inbox-list";
import { ALL_FILTER } from "./inbox-view";
import { useInboxCounts } from "./useInboxCounts";
import { openingFilter, useInboxAddress, viewKey } from "./useInboxAddress";
import { useInboxPage } from "./useInboxPage";

interface InboxTabsProps {
  orgId: string;
  tabs: InboxTabDTO[];
  counts: InboxCountsDTO;
  /** When the server read `counts`, ms. */
  countsReadAt: number;
  initial: { platform: InboxPlatform; filterKey: string; page: (ConversationPageDTO & { after: string }) | null };
  /** What sits between the platform tabs and the filters (the product questions strip). */
  between?: ReactNode;
}

/**
 * The platform tabs, the filters and the list (ux "Inbox list"): a switch re-reads the list alone, so the header,
 * the tabs and their counts stay where they are (Q28). Counts follow the feed through `useInboxCounts`.
 */
export function InboxTabs({ orgId, tabs, counts: rendered, countsReadAt, initial, between }: InboxTabsProps) {
  const counts = useInboxCounts(orgId, countsReadAt) ?? rendered;
  const platforms = tabs.map((t) => t.platform);
  const address = useInboxAddress(orgId, platforms, initial);
  const inbox = useInboxPage(orgId, { ...address.view, key: address.key, filter: address.filter, untouched: address.untouched }, { key: viewKey(initial), page: initial.page });
  const { platform, filterKey } = address.view;
  const countsOf = (p: InboxPlatform) => counts.platforms.find((c) => c.platform === p) ?? { needsYou: 0, unread: 0 };
  const tabCounts = countsOf(platform);
  const href = (p: InboxPlatform, f?: string) => ROUTES.org.inbox(orgId, p, f);

  return (
    <>
      {tabs.length > 1 && (
        <PageTabs
          variant="segmented"
          label={INBOX_COPY.platformsLabel}
          current={platform}
          onSelect={(key) => {
            const next = key as InboxPlatform;
            if (next !== platform) address.show({ platform: next, filterKey: openingFilter(countsOf(next).needsYou) });
          }}
          tabs={tabs.map(({ platform: p }) => {
            const c = countsOf(p);
            return { key: p, label: PLATFORM_NAME[p], href: href(p, openingFilter(c.needsYou)), count: c.needsYou || c.unread || 0 };
          })}
        />
      )}
      {between}
      <PageTabs
        label={INBOX_COPY.filtersLabel}
        current={filterKey}
        onSelect={(key) => key !== filterKey && address.show({ platform, filterKey: key })}
        tabs={[
          { key: ALL_FILTER, label: INBOX_COPY.filters.all, href: href(platform, ALL_FILTER) },
          { key: INBOX_FILTER.NEEDS_YOU, label: INBOX_COPY.filters.needsYou, href: href(platform, INBOX_FILTER.NEEDS_YOU), count: tabCounts.needsYou },
          { key: INBOX_FILTER.UNREAD, label: INBOX_COPY.filters.unread, href: href(platform, INBOX_FILTER.UNREAD), count: tabCounts.unread },
          { key: INBOX_FILTER.AUTO, label: INBOX_COPY.filters.auto, href: href(platform, INBOX_FILTER.AUTO) },
        ]}
      />
      {inbox.page ? (
        <InboxList
          key={address.key}
          orgId={orgId}
          platform={platform}
          filter={address.filter}
          handle={tabs.find((t) => t.platform === platform)?.handle ?? null}
          initial={inbox.page}
        />
      ) : inbox.error ? (
        <ErrorState description={INBOX_COPY.loadError} onRetry={inbox.retry} />
      ) : (
        <SkeletonRows count={6} />
      )}
    </>
  );
}
