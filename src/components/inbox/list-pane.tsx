"use client";

import { useParams } from "next/navigation";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { SkeletonRows } from "@/components/shared/states/skeletons";
import { FORM_FACTOR_QUERY, useMediaQuery } from "@/hooks/core/useMediaQuery";
import { INBOX_COPY } from "./inbox-copy";
import { InboxList } from "./inbox-list";
import { useListPane } from "./useListPane";
import { useThreadPanePlatform } from "./thread-pane";

/**
 * The thread's tab, beside it from `lg:` (ux Screens: "right pane from lg:"). It lives in the threads' layout, so a
 * chat switch keeps its rows, scroll and feed; only the thread re-renders. A phone shows the list as its own page.
 */
export function ListPane({ orgId }: { orgId: string }) {
  const desktop = useMediaQuery(FORM_FACTOR_QUERY.desktop);
  const platform = useThreadPanePlatform();
  const current = useParams<{ conversationId?: string }>().conversationId;
  const page = useListPane(orgId, platform, desktop);
  if (!desktop) return null;
  if (page.error) return <ErrorState description={INBOX_COPY.loadError} onRetry={() => void page.refetch()} as="h2" />;
  // No platform yet means no thread has said one (a missing chat never will): nothing to show beside it.
  if (!platform) return null;
  if (!page.data) return <SkeletonRows count={6} />;
  return <InboxList key={platform} orgId={orgId} platform={platform} filter={undefined} handle={null} current={current} initial={page.data} />;
}
