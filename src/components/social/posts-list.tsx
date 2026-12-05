"use client";

import { useState } from "react";
import NextImage from "next/image";
import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { ResourceList, type ResourceColumn } from "@/components/shared/resource-list";
import { SelectionBar } from "@/components/shared/selection-bar";
import { SectionHeader } from "@/components/shared/SectionHeader";
import type { PostDestinationKind, PostListRowDTO, PostTab } from "@server/social/post.types";
import { POST_TAB } from "@server/social/post.types";
import { ROUTES } from "@server/shared/routes";
import { PostDestinationBadge } from "./post-destination-badge";
import { PostReleaseControls, PostScheduleSheet } from "./post-release-controls";
import { failedLine, releasableIds, whenWords } from "./post-view";
import { POSTS_COPY } from "./social-copy";
import { usePostRelease } from "./usePostRelease";
import { Button } from "@/components/ui/button";

export interface PostRowView extends PostListRowDTO {
  /** The first picture, or a video's poster; null when there is none to show. */
  thumb: string | null;
}

export interface PostRowGroup {
  /** "This week", "Last week", "Week of 9 Nov" on Published; null elsewhere. */
  heading: string | null;
  rows: PostRowView[];
}

interface PostsListProps {
  orgId: string;
  tab: PostTab;
  groups: PostRowGroup[];
  connected: Record<PostDestinationKind, boolean>;
  /** Drafts open in the composer, as left (journey 9). */
  draftHref?: boolean;
}

const THUMB_SIZES = "48px";

/**
 * A tab's rows (ux.md "State matrix — Posts page"): first picture, caption's first line, when, a badge per place.
 * On Saved, a row whose places are connected again offers Post now and Schedule, and several go together in the
 * SelectionBar (journey 7). Nothing posts by itself.
 */
export function PostsList({ orgId, tab, groups, connected, draftHref }: PostsListProps) {
  const saved = tab === POST_TAB.SAVED;
  const { release, pendingKey } = usePostRelease(orgId);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const all = groups.flatMap((g) => g.rows);
  const pickedIds = all.filter((row) => selected.has(row.id)).flatMap((row) => releasableIds(row.destinations, connected));

  const columns: ResourceColumn<PostRowView>[] = [
    { key: "post", label: POSTS_COPY.columns.post, phone: "title", cell: (row) => row.captionLine || POSTS_COPY.noCaption },
    {
      key: "when",
      label: POSTS_COPY.columns.when,
      phone: "meta",
      cell: (row) => [row.scheduledAt ? whenWords(row.scheduledAt) : null, failedLine(row.failed, row.destinations.length)].filter(Boolean).join(" · "),
    },
    {
      key: "places",
      label: POSTS_COPY.columns.places,
      phone: "status",
      cell: (row) => (
        <span className="flex flex-wrap gap-1">
          {row.destinations.map((d) => (
            <PostDestinationBadge key={d.id} destination={d} />
          ))}
        </span>
      ),
    },
  ];
  if (saved) {
    columns.push({
      key: "actions",
      label: POSTS_COPY.columns.actions,
      phone: "trailing",
      align: "end",
      cell: (row) => {
        const ids = releasableIds(row.destinations, connected);
        return ids.length > 0 ? (
          <span className="relative z-10">
            <PostReleaseControls ids={ids} release={release} pendingKey={pendingKey} />
          </span>
        ) : null;
      },
    });
  }

  return (
    <div className="space-y-6">
      {groups.map((group, i) => (
        <section key={group.heading ?? i} className="space-y-2">
          {group.heading && <SectionHeader title={group.heading} as="h2" />}
          <ResourceList
            label={POSTS_COPY.listLabel}
            rows={group.rows}
            rowKey={(row) => row.id}
            rowLabel={(row) => row.captionLine || POSTS_COPY.noCaption}
            columns={columns}
            rowHref={(row) => (draftHref ? ROUTES.org.editPost(orgId, row.id) : ROUTES.org.post(orgId, row.id))}
            thumbnail={(row) => (
              <span className="relative flex size-12 items-center justify-center overflow-hidden rounded-field bg-muted text-muted-foreground">
                {row.thumb ? <NextImage src={row.thumb} alt="" fill sizes={THUMB_SIZES} className="object-cover" /> : <Icon name="photo" />}
              </span>
            )}
            selection={saved ? { selected, onChange: setSelected } : undefined}
          />
        </section>
      ))}
      {saved && (
        <SelectionBar
          count={selected.size}
          noun={POSTS_COPY.selected}
          onClear={() => setSelected(new Set())}
          actions={[
            {
              label: POSTS_COPY.postAllNow,
              pending: pendingKey !== null && pickedIds.length > 0 && pendingKey.endsWith("@now"),
              onClick: () => void release({ ids: pickedIds, at: null }).then((ok) => ok && setSelected(new Set())),
            },
            {
              label: POSTS_COPY.scheduleEllipsis,
              onClick: () => undefined,
              wrap: (button) => (
                <PostScheduleSheet ids={pickedIds} release={release} pendingKey={pendingKey} label={POSTS_COPY.scheduleEllipsis} trigger={button} />
              ),
            },
          ]}
        />
      )}
    </div>
  );
}

/** The "N posts waiting for Instagram" line with Connect, at the top of Saved while a place is not connected (ux.md). */
export function PostsWaitingNote({ orgId, lines }: { orgId: string; lines: Array<{ platform: string; posts: number }> }) {
  if (lines.length === 0) return null;
  return (
    <ul className="space-y-2">
      {lines.map((line) => (
        <li key={line.platform} className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border bg-card px-4 py-3">
          <span className="text-small">{POSTS_COPY.waitingFor(line.posts, line.platform)}</span>
          <Button asChild size="sm" variant="outline">
            <Link href={ROUTES.org.channels(orgId)} prefetch={false}>{POSTS_COPY.connect(line.platform)}</Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}
