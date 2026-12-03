// Each place's connection is its plug's answer (post-composer D2), so the plugs register before any read.
import "@server/social/status-handoff.plug";
import "@server/channels/instagram-publish.service";
import { postCaptionService } from "@server/social/post-caption.service";
import { postsRead } from "@server/social/posts.read";
import { productsRepository } from "@server/catalog/product.read.repository";
import { formatCurrency } from "@server/shared/money";
import {
  POST_DESTINATION_STATE,
  POST_STATE,
  type PostComposerContextDTO,
  type PostDetailDTO,
  type PostListPageDTO,
  type PostTab,
  type PostTabCounts,
  type PostWaitingDTO,
} from "@server/social/post.types";

export interface PostsOverview {
  counts: PostTabCounts;
  waiting: PostWaitingDTO[];
  context: PostComposerContextDTO;
}

/** What the Posts page, the post detail and the composer read (post-composer unit 4). A failed list costs the list, not the page. */
export const postsDAL = {
  async overview(orgId: string): Promise<PostsOverview> {
    const [counts, waiting, context] = await Promise.all([postsRead.counts(orgId), postsRead.waiting(orgId), postsRead.composerContext(orgId)]);
    return { counts, waiting, context };
  },

  /** A tab's page with each row's first picture; null when the read failed (ux.md Retryable error). */
  async page(orgId: string, tab: PostTab, after: string | null): Promise<(PostListPageDTO & { thumbs: Record<string, string | null> }) | null> {
    try {
      const page = await postsRead.page(orgId, tab, after);
      const firsts = page.rows.flatMap((r) => (r.firstMediaId ? [r.firstMediaId] : []));
      const media = await postsRead.media(orgId, firsts);
      return { ...page, thumbs: Object.fromEntries(media.map((m) => [m.id, m.src])) };
    } catch (error) {
      console.error("[Posts] list read failed:", error instanceof Error ? error.name : error);
      return null;
    }
  },

  /**
   * The detail, with the price line a held place shows (D6) and the note a post still to go out shows
   * (ai-images/social-posts journey 5); `rewritable` false when a number swap cannot make it true (Q52).
   */
  async detail(orgId: string, postId: string): Promise<{ detail: PostDetailDTO; price: { was: string; now: string; rewritable: boolean } | null }> {
    const detail = await postsRead.detail(orgId, postId);
    const held = detail.destinations.some((d) => d.state === POST_DESTINATION_STATE.HELD_PRICE);
    const toGo = detail.post.state === POST_STATE.SCHEDULED || detail.post.state === POST_STATE.SAVED;
    if (!detail.post.caption || !(held || toGo)) return { detail, price: null };
    const changes = await postCaptionService.priceChanges(orgId, postId);
    const [change] = changes;
    return {
      detail,
      price: change ? { was: formatCurrency(change.wasPaise), now: formatCurrency(change.nowPaise), rewritable: changes.every((c) => c.rewritable) } : null,
    };
  },

  context: (orgId: string) => postsRead.composerContext(orgId),

  /** The product picker's first page, so it is not empty on arrival. */
  products: (orgId: string) => productsRepository.listForPicker({ orgId }),
};
