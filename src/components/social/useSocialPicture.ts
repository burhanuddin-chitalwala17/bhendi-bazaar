"use client";

import { useState } from "react";

import { useMutation } from "@/hooks/core/useMutation";
import type { SocialPicturePresetsDto } from "@server/content/enhancement.types";
import { styledShotApiClient } from "@/components/content/styledShotApiClient";
import type { PostDraftDTO } from "@server/social/post.types";
import { COMPOSER_COPY } from "./social-copy";

/** Nothing named yet: no shape, nothing to follow, no words (ux.md Make a picture, Empty). */
const EMPTY: SocialPicturePresetsDto = { aspect: null, referenceRefs: [], lettering: [] };

/**
 * Make a picture (ai-images/social-posts journey 1): saves the draft so the server reads what is on screen, then asks
 * what the window starts from. `presets` non-null is the window open.
 */
export function useSocialPicture(orgId: string, flush: () => Promise<Pick<PostDraftDTO, "id"> | null>) {
  const [presets, setPresets] = useState<SocialPicturePresetsDto | null>(null);
  const open = useMutation(
    async () => {
      const post = await flush();
      return post ? (await styledShotApiClient.presets(orgId, post.id)).presets : EMPTY;
    },
    { onSuccess: setPresets, errorMessage: COMPOSER_COPY.couldNotOpen },
  );
  return { presets, open, close: () => setPresets(null) };
}
