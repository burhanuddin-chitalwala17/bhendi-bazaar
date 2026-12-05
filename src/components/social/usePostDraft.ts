"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "@/lib/api-error";
import type { InstagramFieldsDTO } from "@server/channels/instagram-fields.types";
import {
  POST_DESTINATION_KIND,
  POST_STATE,
  type PostDestinationKind,
  type PostDetailDTO,
  type PostDraftDTO,
  type PostMediaDTO,
} from "@server/social/post.types";
import { ROUTES } from "@server/shared/routes";
import { fieldsToSend, igFieldsOf } from "./instagram-fold";
import { postsApiClient } from "./postsApiClient";

export interface PostProduct {
  id: string;
  name: string;
}

export interface PostContentState {
  caption: string;
  media: PostMediaDTO[];
  products: PostProduct[];
  destinations: PostDestinationKind[];
  /** "More for Instagram" (instagram-publishing D5): one set for the post, fitted to each Instagram place on send. */
  instagram: InstagramFieldsDTO;
}

const AUTOSAVE_MS = 800;
const INSTAGRAM_KINDS: readonly PostDestinationKind[] = [POST_DESTINATION_KIND.IG_FEED, POST_DESTINATION_KIND.IG_STORY];

/** The write's body: the post, and the Instagram fields for each Instagram place picked. */
export const bodyOf = (c: PostContentState) => ({
  caption: c.caption,
  mediaIds: c.media.map((m) => m.id),
  productIds: c.products.map((p) => p.id),
  destinations: c.destinations,
  fields: Object.fromEntries(
    c.destinations.filter((k) => INSTAGRAM_KINDS.includes(k)).map((k) => [k, { ...fieldsToSend(k, c.instagram, c.media) }]),
  ),
});

const hasContent = (c: PostContentState) => c.caption.trim() !== "" || c.media.length > 0 || c.products.length > 0;

/**
 * The composer's post (D3, Q15, Q16): what the shop has picked, the version the next write carries, and the
 * draft autosave, debounced 800 ms. A new post becomes a draft at its first content; on a stale save `onStale` has
 * the page read the newer draft again (Q15). A scheduled post is not autosaved: Save changes schedules it again (Q16).
 */
export function usePostDraft(orgId: string, initial: PostDetailDTO | null, firstPlaces: PostDestinationKind[], onStale: () => void) {
  const [content, setContent] = useState<PostContentState>(() =>
    initial
      ? {
          caption: initial.post.caption,
          media: initial.media,
          products: initial.products,
          destinations: initial.post.destinations,
          instagram: igFieldsOf(initial.post.fields[POST_DESTINATION_KIND.IG_FEED] ?? initial.post.fields[POST_DESTINATION_KIND.IG_STORY]),
        }
      : { caption: "", media: [], products: [], destinations: firstPlaces, instagram: igFieldsOf(null) },
  );
  const [post, setPost] = useState<Pick<PostDraftDTO, "id" | "version" | "state" | "updatedAt"> | null>(initial ? initial.post : null);
  const [saving, setSaving] = useState(false);
  const dirty = useRef(false);
  const inFlight = useRef<Promise<Pick<PostDraftDTO, "id" | "version"> | null> | null>(null);
  const latest = useRef({ content, post });
  latest.current = { content, post };

  const autosaves = !post || post.state === POST_STATE.DRAFT;

  const update = useCallback((change: (current: PostContentState) => PostContentState) => {
    dirty.current = true;
    setContent(change);
  }, []);

  /** Write what is on screen now; resolves to the draft's id and version, or null for an empty new post. Throws what the write did. */
  const flush = useCallback(async (): Promise<Pick<PostDraftDTO, "id" | "version"> | null> => {
    // A write started while this one waited is waited for too, so the version read is the newest.
    while (inFlight.current) await inFlight.current.catch(() => null);
    const { content: now, post: stored } = latest.current;
    if (stored && stored.state !== POST_STATE.DRAFT) return stored;
    if (!dirty.current) return stored;
    if (!stored && !hasContent(now)) return null;
    dirty.current = false;
    setSaving(true);
    const write = (async () => {
      try {
        const { post: saved } = stored
          ? await postsApiClient.save(orgId, stored.id, { ...bodyOf(now), version: stored.version })
          : await postsApiClient.create(orgId, bodyOf(now));
        setPost(saved);
        latest.current = { ...latest.current, post: saved };
        // A new post is now a draft with an address of its own, so a reload or a re-read opens it (journey 9).
        if (!stored) window.history.replaceState(null, "", ROUTES.org.editPost(orgId, saved.id));
        return saved;
      } catch (error) {
        // A stale save is not retried: the page reads the newer draft (Q15). Anything else tries again.
        if (!(error instanceof ApiError && error.status === 409)) dirty.current = true;
        throw error;
      } finally {
        setSaving(false);
      }
    })();
    inFlight.current = write;
    try {
      return await write;
    } finally {
      if (inFlight.current === write) inFlight.current = null;
    }
  }, [orgId]);

  useEffect(() => {
    if (!autosaves || !dirty.current) return;
    const timer = setTimeout(
      () => void flush().catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 409) onStale();
      }),
      AUTOSAVE_MS,
    );
    return () => clearTimeout(timer);
  }, [content, autosaves, flush, onStale]);

  // Leaving within the debounce still keeps the last change (ux-patterns §5).
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => void flushRef.current().catch(() => undefined), []);

  /** A caption the server rewrote and saved (Update price): taken as the stored version, not as an edit to save again. */
  const adopt = useCallback((saved: PostDraftDTO) => {
    setPost(saved);
    latest.current = { ...latest.current, post: saved };
    setContent((c) => ({ ...c, caption: saved.caption }));
  }, []);

  return { content, update, post, saving, flush, autosaves, adopt };
}
