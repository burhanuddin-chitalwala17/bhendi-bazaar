"use client";

import { useState } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { POST_DESTINATION_STATE, POST_STATE, type PostDestinationDTO, type PostState } from "@server/social/post.types";
import { ROUTES } from "@server/shared/routes";
import { PostReleaseControls } from "./post-release-controls";
import { isRetrying, republishableFrom } from "./post-view";
import { DESTINATION_COPY, PLACE_COPY, POST_DETAIL_COPY, POSTS_COPY } from "./social-copy";
import { usePostCommands } from "./usePostCommands";
import { usePostRelease } from "./usePostRelease";

interface DestinationActionsProps {
  orgId: string;
  postId: string;
  destination: PostDestinationDTO;
  connected: boolean;
  /** Waiting places are released only from Saved, a failed one from a done or saved post (Q20, Q22). */
  postState: PostState;
}

/** One place's action on the post detail (ux.md "A destination on the post detail"). */
export function PostDestinationActions({ orgId, postId, destination: d, connected, postState }: DestinationActionsProps) {
  const saved = postState === POST_STATE.SAVED;
  const { release, pendingKey } = usePostRelease(orgId);
  const { updatePrice } = usePostCommands(orgId, postId);
  const platform = PLACE_COPY[d.kind].platform;
  const ids = [d.id];
  const connect = (label: string) => (
    <Button asChild size="sm" variant="outline">
      <Link href={ROUTES.org.channels(orgId)} prefetch={false}>
        {label}
      </Link>
    </Button>
  );

  if (isRetrying(d)) return null;
  switch (d.state) {
    case POST_DESTINATION_STATE.WAITING:
      if (!connected) return connect(POSTS_COPY.connect(platform));
      return saved ? <PostReleaseControls ids={ids} release={release} pendingKey={pendingKey} /> : null;
    case POST_DESTINATION_STATE.LATE:
      return <PostReleaseControls ids={ids} release={release} pendingKey={pendingKey} />;
    case POST_DESTINATION_STATE.FAILED:
      if (!republishableFrom(postState)) return null;
      return connected ? (
        <PostReleaseControls ids={ids} release={release} pendingKey={pendingKey} nowLabel={POST_DETAIL_COPY.publishNow} />
      ) : (
        connect(POST_DETAIL_COPY.reconnect)
      );
    case POST_DESTINATION_STATE.HELD_PRICE:
      return (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" pending={updatePrice.isLoading} onClick={() => void updatePrice.mutate().catch(() => undefined)}>
            {POST_DETAIL_COPY.updatePrice}
          </Button>
          <PostReleaseControls ids={ids} release={release} pendingKey={pendingKey} nowLabel={POST_DETAIL_COPY.publishAsIs} asIs scheduleLabel={POST_DETAIL_COPY.schedule} />
        </div>
      );
    case POST_DESTINATION_STATE.PUBLISHED:
      return d.permalink ? (
        <Button asChild size="sm" variant="outline">
          <a href={d.permalink} target="_blank" rel="noopener noreferrer">
            {DESTINATION_COPY.viewOn(platform)}
            <Icon name="external" className="ml-1" />
          </a>
        </Button>
      ) : null;
    case POST_DESTINATION_STATE.READY:
      return (
        <Button asChild size="sm">
          <Link href={ROUTES.org.postStatus(orgId, postId)} prefetch={false}>
            {POST_DETAIL_COPY.share}
          </Link>
        </Button>
      );
    default:
      return null;
  }
}

/**
 * The post's own actions (ux.md detail: Scheduled "Edit · Cancel post", Cancelled "Duplicate"; journeys 5, 6): Edit while
 * nothing was tried, Cancel post behind its sheet, Duplicate always.
 */
export function PostMenu({ orgId, postId, editable, cancellable }: { orgId: string; postId: string; editable: boolean; cancellable: boolean }) {
  const { cancel, duplicate } = usePostCommands(orgId, postId);
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {editable && (
        <Button asChild variant="outline">
          <Link href={ROUTES.org.editPost(orgId, postId)} prefetch={false}>
            {POST_DETAIL_COPY.edit}
          </Link>
        </Button>
      )}
      <Button variant="outline" pending={duplicate.isLoading} onClick={() => void duplicate.mutate().catch(() => undefined)}>
        {POST_DETAIL_COPY.duplicate}
      </Button>
      {cancellable && (
        <HandoffSheet
          open={confirming}
          onOpenChange={setConfirming}
          wide={HANDOFF_WIDE.POPOVER}
          title={POST_DETAIL_COPY.cancelTitle}
          description={POST_DETAIL_COPY.cancelBody}
          closeLabel={POST_DETAIL_COPY.keepIt}
          trigger={<Button variant="ghost">{POST_DETAIL_COPY.cancelPost}</Button>}
        >
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirming(false)}>
              {POST_DETAIL_COPY.keepIt}
            </Button>
            <Button
              variant="destructive"
              pending={cancel.isLoading}
              onClick={() =>
                void cancel
                  .mutate()
                  .then(() => setConfirming(false))
                  .catch(() => undefined)
              }
            >
              {POST_DETAIL_COPY.cancelPost}
            </Button>
          </div>
        </HandoffSheet>
      )}
    </div>
  );
}
