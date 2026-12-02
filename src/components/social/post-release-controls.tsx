"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { PostWhenPicker, type WhenValue } from "./post-when-picker";
import { keyOf, type ReleaseRequest } from "./usePostRelease";
import { POSTS_COPY, WHEN_COPY } from "./social-copy";

interface PostReleaseControlsProps {
  ids: string[];
  release: (request: ReleaseRequest) => Promise<boolean>;
  pendingKey: string | null;
  /** The Post now label: "Post now", "Publish now", "Post all now". */
  nowLabel?: string;
  scheduleLabel?: string;
  asIs?: boolean;
  size?: "sm" | "default";
}

/** Post now · Schedule for places the shop releases (ux.md Saved tab, Held: late; journey 7). Nothing posts by itself. */
export function PostReleaseControls({ ids, release, pendingKey, nowLabel = POSTS_COPY.postNow, scheduleLabel = POSTS_COPY.schedule, asIs, size = "sm" }: PostReleaseControlsProps) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button size={size} pending={pendingKey === keyOf({ ids, at: null, asIs })} onClick={() => void release({ ids, at: null, asIs })}>
        {nowLabel}
      </Button>
      <PostScheduleSheet ids={ids} release={release} pendingKey={pendingKey} label={scheduleLabel} asIs={asIs} size={size} />
    </div>
  );
}

/** Schedule… : a time for the picked places, from the when chips (journey 7). */
export function PostScheduleSheet({
  ids,
  release,
  pendingKey,
  label,
  asIs,
  size = "sm",
  trigger,
}: Pick<PostReleaseControlsProps, "ids" | "release" | "pendingKey" | "asIs" | "size"> & { label: string; trigger?: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<WhenValue>(undefined);
  const [error, setError] = useState<string | null>(null);

  async function schedule() {
    if (typeof at !== "string") {
      setError(WHEN_COPY.pickTime);
      return;
    }
    if (await release({ ids, at, asIs })) setOpen(false);
  }

  return (
    <HandoffSheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setAt(undefined);
          setError(null);
        }
      }}
      wide={HANDOFF_WIDE.POPOVER}
      title={WHEN_COPY.sheetTitle}
      description={WHEN_COPY.sheetDescription}
      closeLabel={WHEN_COPY.close}
      trigger={
        trigger ?? (
          <Button size={size} variant="outline">
            {label}
          </Button>
        )
      }
    >
      <PostWhenPicker value={at} onChange={(next) => { setAt(next); setError(null); }} withNow={false} error={error} inline />
      <div className="flex justify-end">
        <Button pending={typeof at === "string" && pendingKey === keyOf({ ids, at, asIs })} onClick={() => void schedule()}>
          {WHEN_COPY.schedule}
        </Button>
      </div>
    </HandoffSheet>
  );
}
