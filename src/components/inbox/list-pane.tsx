"use client";

import { ErrorState } from "@/components/shared/states/ErrorState";
import { SkeletonRows } from "@/components/shared/states/skeletons";
import { FORM_FACTOR_QUERY, useMediaQuery } from "@/hooks/core/useMediaQuery";
import type { InboxPlatform } from "@server/inbox/inbox-view.types";
import { INBOX_COPY } from "./inbox-copy";
import { InboxList } from "./inbox-list";
import { useListPane } from "./useListPane";

/** The thread's tab, beside it from `lg:` (ux Screens: "right pane from lg:"). A phone shows the list as its own page. */
export function ListPane({ orgId, platform, current }: { orgId: string; platform: InboxPlatform; current: string }) {
  const desktop = useMediaQuery(FORM_FACTOR_QUERY.desktop);
  const page = useListPane(orgId, platform, desktop);
  if (!desktop) return null;
  if (page.error) return <ErrorState description={INBOX_COPY.loadError} onRetry={() => void page.refetch()} as="h2" />;
  if (!page.data) return <SkeletonRows count={6} />;
  return <InboxList orgId={orgId} platform={platform} filter={undefined} handle={null} current={current} initial={page.data} />;
}
