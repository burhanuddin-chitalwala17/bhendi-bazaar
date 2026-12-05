import { MediaAssetKind } from "@prisma/client";
import { mediaAssetService } from "@server/catalog/media-asset.service";
import { productService } from "@server/catalog/product.service";
import { NotFoundError } from "@server/shared/domain-error";
import { indiaWeekStart } from "@server/shared/india-time";
import { destinationPlug } from "./destinations";
import { worstDestination } from "./post-rules";
import { postDestinationRepository } from "./post-destination.repository";
import { postRepository, type PostListCursor, type PostListRow } from "./post.repository";
import {
  POST_COPY,
  POST_DESTINATION_KINDS,
  POST_MEDIA_KIND,
  type PostComposerContextDTO,
  type PostDetailDTO,
  type PostMediaDTO,
  POST_DESTINATION_STATE,
  POST_LIST_PAGE_SIZE,
  POST_TAB,
  POST_TABS,
  POST_EXCERPT_MAX,
  type PlatformPostDTO,
  type PostDestinationKind,
  type PostDestinationState,
  type PostListPageDTO,
  type PostListRowDTO,
  type PostState,
  type PostTab,
  type PostTabCounts,
  type PostWaitingDTO,
  type PostWeekDTO,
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

const toDestination = (d: PostListRow["destinations"][number]) => ({
    id: d.id,
    kind: d.kind as PostDestinationKind,
    state: d.state as PostDestinationState,
    permalink: d.permalink,
    errorCode: d.errorCode,
    errorText: d.errorText,
    attempts: d.attempts,
    publishedAt: d.publishedAt?.toISOString() ?? null,
});

function toRow(tab: PostTab, row: PostListRow): PostListRowDTO {
  const destinations = row.destinations.map(toDestination);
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

/** Each id in order; one no longer ready in the library is `missing`, so the composer can say so (ux.md Stale). */
async function mediaOf(orgId: string, ids: readonly string[]): Promise<PostMediaDTO[]> {
  const assets = new Map((await mediaAssetService.readyInLibrary(orgId, [...ids])).map((a) => [a.id, a]));
  return ids.map((id) => {
    const asset = assets.get(id);
    if (!asset) return { id, kind: POST_MEDIA_KIND.OTHER, src: null, missing: true, aiMade: false };
    if (asset.kind === MediaAssetKind.IMAGE) return { id, kind: POST_MEDIA_KIND.IMAGE, src: asset.ref, missing: false, aiMade: asset.aiMade };
    if (asset.kind === MediaAssetKind.VIDEO) return { id, kind: POST_MEDIA_KIND.VIDEO, src: asset.poster, missing: false, aiMade: asset.aiMade };
    return { id, kind: POST_MEDIA_KIND.OTHER, src: null, missing: false, aiMade: asset.aiMade };
  });
}

/** "This week" on Home is the last seven days, as automatic replies count theirs (social-home Q6). */
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const postsRead = {
  /** "N posts waiting for Instagram" on the card, Home and the Saved tab (D5): per place, waiting and offered. */
  async waiting(orgId: string): Promise<PostWaitingDTO[]> {
    return await postDestinationRepository.waitingSummary(orgId);
  },

  /** The Home card's posts figure (social-home D1): posts out in the last seven days, and the next one due. */
  async week(orgId: string, now = new Date()): Promise<PostWeekDTO> {
    const [published, next] = await Promise.all([
      postRepository.countPublishedSince(orgId, new Date(now.getTime() - WEEK_MS)),
      postRepository.nextScheduledAt(orgId),
    ]);
    return { published, nextDueAt: next?.toISOString() ?? null };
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

  /** The shop's post a comment is on, by the platform's id (inbox-core Q29); null for one made in the platform's own app. */
  async onPlatform(orgId: string, platformId: string): Promise<PlatformPostDTO | null> {
    const row = await postDestinationRepository.onPlatform(orgId, platformId);
    if (!row) return null;
    const media = await mediaOf(orgId, row.post.mediaIds);
    // By code point, so an emoji at the cut is never split in half.
    const line = Array.from(row.post.caption.split("\n").find((l) => l.trim())?.trim() ?? "");
    return {
      postId: row.post.id,
      picture: media.find((m) => m.src)?.src ?? null,
      excerpt: line.length > POST_EXCERPT_MAX ? `${line.slice(0, POST_EXCERPT_MAX - 1).join("").trimEnd()}…` : line.join(""),
      publishedAt: row.publishedAt?.toISOString() ?? null,
      permalink: row.permalink,
    };
  },

  /** The rows' first pictures, by id (ux.md Posts page "Success"). */
  async media(orgId: string, ids: readonly string[]): Promise<PostMediaDTO[]> {
    return await mediaOf(orgId, ids);
  },

  /** The post detail and the composer's edit: content, each destination's state, its pictures and products. */
  async detail(orgId: string, id: string): Promise<PostDetailDTO> {
    const row = await postRepository.findDetail(orgId, id);
    if (!row) throw new NotFoundError(POST_COPY.notFound);
    const [media, names] = await Promise.all([mediaOf(orgId, row.mediaIds), productService.namesByIds(row.productIds)]);
    return {
      post: {
        id: row.id,
        version: row.version,
        state: row.state as PostState,
        caption: row.caption,
        mediaIds: row.mediaIds,
        productIds: row.productIds,
        destinations: row.destinations.map((d) => d.kind as PostDestinationKind),
        fields: Object.fromEntries(row.destinations.map((d) => [d.kind, d.fields ?? {}])),
        scheduledAt: row.scheduledAt?.toISOString() ?? null,
        updatedAt: row.updatedAt.toISOString(),
      },
      destinations: row.destinations.map(toDestination),
      media,
      products: row.productIds.flatMap((p) => (names.has(p) ? [{ id: p, name: names.get(p)! }] : [])),
      cancelledBy: row.cancelledBy?.name ?? null,
    };
  },

  /**
   * Each place connected or not, as its plug answers (Q13), and the last post's places (ux.md First use). The
   * caller imports the plug modules, so social names no platform.
   */
  async composerContext(orgId: string): Promise<PostComposerContextDTO> {
    const [needed, last] = await Promise.all([
      Promise.all(POST_DESTINATION_KINDS.map(async (kind) => {
        const plug = destinationPlug(kind);
        return plug ? !(await plug.connectionNeeded(orgId)) : false;
      })),
      postRepository.lastDestinationKinds(orgId),
    ]);
    return {
      connected: Object.fromEntries(POST_DESTINATION_KINDS.map((kind, i) => [kind, needed[i]])) as PostComposerContextDTO["connected"],
      lastDestinations: last.filter((k): k is PostDestinationKind => (POST_DESTINATION_KINDS as readonly string[]).includes(k)),
    };
  },
};
