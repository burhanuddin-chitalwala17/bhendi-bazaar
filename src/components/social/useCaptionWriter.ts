"use client";

import { useCallback, useEffect, useState } from "react";

import { useMutation } from "@/hooks/core/useMutation";
import { ApiError } from "@/lib/api-error";
import { CAPTION_LANGUAGES, type CaptionLanguage } from "@server/content/caption.types";
import type { PostDraftDTO } from "@server/social/post.types";
import { captionApiClient } from "./captionApiClient";
import { CAPTION_WRITER_COPY } from "./social-copy";

const LANGUAGE_KEY = "bb:caption-language";

/**
 * Write a caption (ai-images/social-posts journey 4): the language the shop last chose, remembered on this device, and
 * the draft from the saved post's products. Where the draft goes is the composer's (`placeCaption`).
 */
export function useCaptionWriter(orgId: string, flush: () => Promise<Pick<PostDraftDTO, "id"> | null>) {
  const [language, setLanguage] = useState<CaptionLanguage | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(LANGUAGE_KEY);
      if (stored && (CAPTION_LANGUAGES as readonly string[]).includes(stored)) setLanguage(stored as CaptionLanguage);
    } catch {
      // A blocked store asks for the language again; nothing else depends on it.
    }
  }, []);

  const choose = useCallback((next: CaptionLanguage) => {
    setLanguage(next);
    try {
      localStorage.setItem(LANGUAGE_KEY, next);
    } catch {
      // As above.
    }
  }, []);

  const write = useMutation(
    async (lang: CaptionLanguage) => {
      setFailed(null);
      const post = await flush();
      if (!post) throw new Error(CAPTION_WRITER_COPY.failed);
      return (await captionApiClient.write(orgId, post.id, { language: lang })).draft.caption;
    },
    {
      showToast: false,
      // Short of credit says so (Q53); anything else is the retry line.
      onError: (error) => setFailed(error instanceof ApiError && error.status === 409 ? error.message : CAPTION_WRITER_COPY.failed),
    },
  );

  return { language, choose, write, failed };
}
