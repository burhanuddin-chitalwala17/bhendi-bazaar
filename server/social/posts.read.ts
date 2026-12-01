import { indiaWeekStart } from "@server/shared/india-time";
import { worstDestination } from "./post-rules";
import { postDestinationRepository } from "./post-destination.repository";
import { postRepository, type PostListCursor, type PostListRow } from "./post.repository";
import {
  POST_DESTINATION_STATE,
  POST_LIST_PAGE_SIZE,
  POST_TAB,
  POST_TABS,
  type PostDestinationKind,
  type PostDestinationState,
  type PostListPageDTO,
  type PostListRowDTO,
  type PostState,
  type PostTab,
  type PostTabCounts,
  type PostWaitingDTO,
} from "./post.types";

/** The Posts page's read model (post-composer D9; spec R8, R11): tabs by keyset, counts, weeks. */

function encodeCursor(at: Date, id: string): string {
  return Buffer.from(JSON.stringify([at.toISOString(), id])).toString("base64url");
}

/** A cursor the page handed out; anything else reads as the first page, never an error. */
function decodeCursor(cursor: string | null | undefined): PostListCursor | null {
  if (!cursor) return null;
  try {
    const [at, id] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown[];
    const date = typeof at === "string" ? new Date(at) : null;
    return date && !Number.isNaN(date.getTime()) && typeof id === "string" ? { at: date, id } : null;
  } catch {
    return null;
  }
}

function toRow(tab: PostTab, row: PostListRow): PostListRowDTO {
  const destinations = row.destinations.map((d) => ({
    id: d.id,
    kind: d.kind as PostDestinationKind,
    state: d.state as PostDestinationState,
    permalink: d.permalink,
    errorCode: d.errorCode,
    errorText: d.errorText,
    attempts: d.attempts,
    publishedAt: d.publishedAt?.toISOString() ?? null,
  }));
  return {
    id: row.id,
    state: row.state as PostState,
    captionLine: row.caption.split("\n", 1)[0] ?? "",
    firstMediaId: row.mediaIds[0] ?? null,
    mediaCount: row.mediaIds.length,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    week: tab === POST_TAB.PUBLISHED && row.scheduledAt ? indiaWeekStart(row.scheduledAt) : null,
    destinations,
    worst: worstDestination(destinations.map((d) => d.state)),
    failed: destinations.filter((d) => d.state === POST_DESTINATION_STATE.FAILED).length,
  };
}

export const postsRead = {
  /** "N posts waiting for Instagram" on the card, Home and the Saved tab (D5): per place, waiting and offered. */
  async waiting(orgId: string): Promise<PostWaitingDTO[]> {
    return await postDestinationRepository.waitingSummary(orgId);
  },

  async page(orgId: string, tab: PostTab, cursor?: string | null): Promise<PostListPageDTO> {
    const rows = await postRepository.listTab(orgId, tab, decodeCursor(cursor), POST_LIST_PAGE_SIZE + 1);
    const page = rows.slice(0, POST_LIST_PAGE_SIZE);
    const last = page.at(-1);
    return {
      rows: page.map((r) => toRow(tab, r)),
      nextCursor: rows.length > POST_LIST_PAGE_SIZE && last ? encodeCursor(postRepository.sortTimeOf(tab, last), last.id) : null,
    };
  },

  async counts(orgId: string): Promise<PostTabCounts> {
    const counts = await Promise.all(POST_TABS.map((tab) => postRepository.countTab(orgId, tab)));
    return Object.fromEntries(POST_TABS.map((tab, i) => [tab, counts[i]])) as PostTabCounts;
  },
};
