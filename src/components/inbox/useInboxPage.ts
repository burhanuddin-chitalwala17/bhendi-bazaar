"use client";

import { useCallback, useState } from "react";
import { useAsyncData } from "@/hooks/core/useAsyncData";
import type { ConversationPageDTO, InboxFilter, InboxPlatform } from "@server/inbox/inbox-view.types";
import { inboxApiClient } from "./inboxApiClient";

type FirstPage = ConversationPageDTO & { after: string };

/**
 * The first page of the list a view shows (inbox-core Q32). The page the server rendered serves its own view until
 * the shop first switches; every view after that is read when chosen, and a reply for a view just left is dropped.
 */
export function useInboxPage(
  orgId: string,
  view: { key: string; platform: InboxPlatform; filter: InboxFilter | undefined; untouched: boolean },
  initial: { key: string; page: FirstPage | null },
) {
  const [retried, setRetried] = useState(false);
  const served = view.untouched && !retried && view.key === initial.key;
  const read = useAsyncData(
    async () => ({ key: view.key, page: await inboxApiClient.list(orgId, { platform: view.platform, filter: view.filter }) }),
    { enabled: !served, refetchDependencies: [orgId, view.key, served] },
  );
  const page = served ? initial.page : read.data?.key === view.key ? read.data.page : null;
  const error = served ? (initial.page ? null : "unavailable") : read.error;
  // The server's read failed: Try again reads it here, as any other view is read.
  const retry = useCallback(() => (served ? setRetried(true) : void read.refetch()), [served, read]);
  return { page, error, retry };
}
