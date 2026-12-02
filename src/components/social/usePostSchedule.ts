"use client";

import { useRef, useState } from "react";

import { useDelayedFlag } from "@/hooks/core/useDelayedFlag";
import { ApiError } from "@/lib/api-error";
import { captionProblem } from "@server/social/post-rules";
import { POST_COPY, POST_DESTINATION_KIND, type PostDestinationKind, type PostDraftDTO } from "@server/social/post.types";
import { postsApiClient } from "./postsApiClient";
import { timeProblem } from "./post-view";
import { WHEN_COPY } from "./social-copy";
import type { PostContentState } from "./usePostDraft";
import type { WhenValue } from "./post-when-picker";

/** The composer's fields a refusal can name, in the order the page scrolls to the first (ux-patterns §3). */
export const COMPOSER_FIELDS = ["mediaIds", "destinations", "caption", "productIds", "at"] as const;
export type ComposerField = (typeof COMPOSER_FIELDS)[number];
export type ComposerProblems = Partial<Record<ComposerField, string>>;
/** `failed` when the write did not answer: "Couldn't schedule. Your draft is safe. Try again." */
export const RETRYABLE = "retryable";

/** What the composer can tell before asking the server (Q4, Q5): the button is never disabled, it explains. */
export function composerProblems(content: PostContentState, at: WhenValue, now: Date): ComposerProblems {
  const problems: ComposerProblems = {};
  if (content.media.length === 0) problems.mediaIds = POST_COPY.noPicture;
  else if (content.media.some((m) => m.missing)) problems.mediaIds = POST_COPY.mediaNotInLibrary;
  if (content.destinations.length === 0) problems.destinations = POST_COPY.noDestination;
  const showsCaption = content.destinations.some((k: PostDestinationKind) => k !== POST_DESTINATION_KIND.IG_STORY);
  const caption = showsCaption ? captionProblem(content.caption) : null;
  if (caption) problems.caption = caption;
  if (at === undefined) problems.at = WHEN_COPY.pickTime;
  else if (typeof at === "string") {
    const time = timeProblem(at, now);
    if (time) problems.at = time;
  }
  return problems;
}

/**
 * Schedule, Post now, Save changes and Save post: one write of the whole post at its version (Q16). Problems come
 * back by field; anything else is retryable, the draft safe (ux.md Retryable error); a post that started
 * publishing meanwhile is the terminal error.
 */
export function usePostSchedule(orgId: string) {
  const [problems, setProblems] = useState<ComposerProblems>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [pending, setPending] = useState(false);
  const running = useRef<Promise<PostDraftDTO | null> | null>(null);
  const slow = useDelayedFlag(pending, 3_000);

  async function submit(
    content: PostContentState,
    at: WhenValue,
    draft: () => Promise<Pick<PostDraftDTO, "id" | "version"> | null>,
    onStale: () => void,
  ): Promise<PostDraftDTO | null> {
    if (running.current) return await running.current;
    const local = composerProblems(content, at, new Date());
    setProblems(local);
    setFailed(null);
    if (Object.keys(local).length > 0) return null;
    const run = (async () => {
      setPending(true);
      try {
        const stored = await draft();
        if (!stored) return null;
        const { post } = await postsApiClient.schedule(orgId, stored.id, {
          version: stored.version,
          caption: content.caption,
          mediaIds: content.media.map((m) => m.id),
          productIds: content.products.map((p) => p.id),
          destinations: content.destinations,
          at: at ?? null,
        });
        return post;
      } catch (error) {
        if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500) {
          setFailed(RETRYABLE);
        } else if (error.message === POST_COPY.notEditable) {
          setLocked(true);
        } else if (error.status === 409) {
          // Changed on another screen (Q15): the page reads the newer post and says so.
          setFailed(error.message);
          onStale();
        } else {
          const fields = error.details.filter((d) => (COMPOSER_FIELDS as readonly string[]).includes(d.path));
          if (fields.length > 0) setProblems(Object.fromEntries(fields.map((d) => [d.path, d.message])));
          else setFailed(error.message);
        }
        return null;
      } finally {
        setPending(false);
        running.current = null;
      }
    })();
    running.current = run;
    return await run;
  }

  return { submit, problems, failed, locked, pending, slow };
}
