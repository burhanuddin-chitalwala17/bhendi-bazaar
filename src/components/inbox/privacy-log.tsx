"use client";

import { ErrorState } from "@/components/shared/states/ErrorState";
import { SkeletonRows } from "@/components/shared/states/skeletons";
import { formatDateTime } from "@/lib/format";
import { PRIVACY_COPY } from "./inbox-copy";
import { untilOf } from "./inbox-format";
import { usePrivacyLog } from "./usePrivacyLog";

/** "Who has opened your chats" (R14, A7): support's opens and live shares, never who at support. */
export function PrivacyLog({ orgId, enabled = true }: { orgId: string; enabled?: boolean }) {
  const { data, loading, error, refetch } = usePrivacyLog(orgId, enabled);
  if (error) return <ErrorState description={PRIVACY_COPY.loadError} onRetry={() => void refetch()} as="h3" />;
  if (loading || !data) return <SkeletonRows count={2} thumbnail={false} />;
  if (data.opens.length === 0 && data.shares.length === 0) return <p className="text-small text-muted-foreground">{PRIVACY_COPY.onlyTeam}</p>;
  return (
    <ul className="flex flex-col gap-2 text-small">
      {data.shares.map((share) => (
        <li key={`share-${share.conversationId}`}>{PRIVACY_COPY.sharedWith(share.person, untilOf(share.until))}</li>
      ))}
      {data.opens.map((open) => (
        <li key={open.id} className="text-muted-foreground">{PRIVACY_COPY.supportOpened(open.person, formatDateTime(open.at))}</li>
      ))}
    </ul>
  );
}
