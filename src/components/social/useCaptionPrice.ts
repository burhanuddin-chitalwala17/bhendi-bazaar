"use client";

import { toast } from "sonner";

import { useAsyncData } from "@/hooks/core/useAsyncData";
import { useMutation } from "@/hooks/core/useMutation";
import type { PostDraftDTO } from "@server/social/post.types";
import { captionApiClient } from "./captionApiClient";
import { priceNote } from "./caption-view";
import { CAPTION_WRITER_COPY } from "./social-copy";

/**
 * The price-changed note in the composer (ai-images/social-posts journey 5): read once for a saved post with a caption;
 * Update price saves what is on screen first, then has the server swap the number and save (Q50).
 */
export function useCaptionPrice(
  orgId: string,
  postId: string | null,
  flush: () => Promise<Pick<PostDraftDTO, "id"> | null>,
  adopt: (saved: PostDraftDTO) => void,
) {
  const read = useAsyncData((signal) => captionApiClient.priceChanges(orgId, postId ?? "", signal), {
    enabled: postId !== null,
    refetchDependencies: [orgId, postId],
  });
  const update = useMutation(
    async () => {
      const post = await flush();
      if (!post) throw new Error(CAPTION_WRITER_COPY.failed);
      return captionApiClient.updatePrice(orgId, post.id);
    },
    {
      onSuccess: ({ post }) => {
        adopt(post);
        read.reset();
        toast.success(CAPTION_WRITER_COPY.updated);
      },
    },
  );
  return { note: read.data ? priceNote(read.data.changes) : null, update };
}
