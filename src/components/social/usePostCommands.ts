"use client";

import { useRouter } from "next/navigation";

import { useMutation } from "@/hooks/core/useMutation";
import { ROUTES } from "@server/shared/routes";
import { captionApiClient } from "./captionApiClient";
import { postsApiClient } from "./postsApiClient";
import { CAPTION_WRITER_COPY, POST_DETAIL_COPY } from "./social-copy";

/**
 * A post's own commands from its detail (journeys 5, 6; D6): cancel keeps it as cancelled, duplicate opens the new
 * draft in the composer, Update price rewrites the caption and releases its held places.
 */
export function usePostCommands(orgId: string, postId: string) {
  const router = useRouter();
  const cancel = useMutation(() => postsApiClient.cancel(orgId, postId), {
    successMessage: POST_DETAIL_COPY.cancelled,
    onSuccess: () => router.refresh(),
  });
  const duplicate = useMutation(() => postsApiClient.duplicate(orgId, postId), {
    onSuccess: ({ post }) => router.push(ROUTES.org.editPost(orgId, post.id)),
  });
  const updatePrice = useMutation(() => captionApiClient.updatePrice(orgId, postId), {
    successMessage: POST_DETAIL_COPY.posted,
    onSuccess: () => router.refresh(),
  });
  // A post not yet held: the number is swapped and saved, nothing is released (ai-images/social-posts journey 5).
  const updateCaption = useMutation(() => captionApiClient.updatePrice(orgId, postId), {
    successMessage: CAPTION_WRITER_COPY.updated,
    onSuccess: () => router.refresh(),
  });
  return { cancel, duplicate, updatePrice, updateCaption };
}
