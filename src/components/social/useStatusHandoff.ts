"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { useAsyncData } from "@/hooks/core/useAsyncData";
import { useMutation } from "@/hooks/core/useMutation";
import { mediaFilesApiClient } from "@/components/org/mediaFilesApiClient";
import { orgMediaApiClient } from "@/components/org/orgMediaApiClient";
import { postsApiClient } from "./postsApiClient";
import { STATUS_HANDOFF_COPY as C } from "./social-copy";
import { STATUS_FILE_KIND, type PostDestinationState, type StatusFileDTO } from "@server/social/post.types";

/** Whether this browser can hand files to another app (Web Share Level 2); null until mounted. */
export function useCanShareFiles(): boolean | null {
  const [can, setCan] = useState<boolean | null>(null);
  useEffect(() => {
    let result = false;
    try {
      const probe = new File([new Uint8Array(1)], "status.jpg", { type: "image/jpeg" });
      result = typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] });
    } catch {
      result = false;
    }
    setCan(result);
  }, []);
  return can;
}

/**
 * The Status's files as `File`s, read ahead of the tap: iOS lets `share` run only inside the tap's own
 * moment, which a download first would use up (whatsapp-status-kit D3).
 */
export function useStatusFiles(orgId: string, files: readonly StatusFileDTO[], enabled: boolean) {
  const ids = files.map((f) => f.assetId);
  return useAsyncData<File[]>(
    async (signal) => {
      const links = await orgMediaApiClient.downloadLinks(orgId, ids, signal);
      return await Promise.all(
        links.files.map(async (link) => {
          const blob = await new Response(await mediaFilesApiClient.open(link.url, signal)).blob();
          const kind = files.find((f) => f.assetId === link.id)?.kind;
          return new File([blob], link.filename, { type: blob.type || (kind === STATUS_FILE_KIND.VIDEO ? "video/mp4" : "image/jpeg") });
        }),
      );
    },
    { enabled: enabled && ids.length > 0, refetchDependencies: [orgId, ids.join(",")] },
  );
}

export const SHARE_PHASE = { READY: "ready", SHARING: "sharing", SHARED: "shared" } as const;
export type SharePhase = (typeof SHARE_PHASE)[keyof typeof SHARE_PHASE];

/**
 * Share to Status (Q2): the caption is copied first, since some targets drop shared text, and the share sheet
 * opens in the same tap. A cancelled sheet changes nothing; back from a share, the page leads with "I've posted it".
 * `refused`: this browser won't share these files (a type it refuses), or a share failed: the page offers Download.
 */
export function useStatusShare(caption: string, files: File[] | null) {
  const [phase, setPhase] = useState<SharePhase>(SHARE_PHASE.READY);
  const [failed, setFailed] = useState(false);
  const filesRefused = useMemo(
    () => !!files?.length && typeof navigator.canShare === "function" && !navigator.canShare({ files }),
    [files],
  );
  const share = useCallback(async () => {
    if (!files?.length) return;
    setPhase(SHARE_PHASE.SHARING);
    if (caption) {
      navigator.clipboard?.writeText(caption).then(() => toast(C.captionCopied), () => undefined);
    }
    try {
      await navigator.share(caption ? { files, text: caption } : { files });
      setPhase(SHARE_PHASE.SHARED);
    } catch (error) {
      setPhase((was) => (was === SHARE_PHASE.SHARING ? SHARE_PHASE.READY : was));
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setFailed(true);
        toast.error(C.shareFailed);
      }
    }
  }, [caption, files]);
  return { phase, share, refused: failed || filesRefused };
}

/** "Copy caption" → "Copied" for a moment. A refused clipboard still leaves the caption selectable. */
export function useCopyCaption(caption: string) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(caption);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // The caption is on screen to select by hand.
    }
  }, [caption]);
  return { copied, copy };
}

const SEEN_KEY = "bb.status-handoff.seen";

/** The one-time line under Share to Status: shown until the first share on this device. */
export function useFirstUse() {
  const [first, setFirst] = useState(false);
  useEffect(() => {
    try {
      setFirst(localStorage.getItem(SEEN_KEY) === null);
    } catch {
      setFirst(false);
    }
  }, []);
  const seen = useCallback(() => {
    setFirst(false);
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      // A blocked store shows the line again next time; nothing else depends on it.
    }
  }, []);
  return { first, seen };
}

/** "I've posted it" and Mark as skipped (D4): the destination's state as the server answers it. */
export function useStatusMarks(orgId: string, postId: string, initial: PostDestinationState) {
  const [state, setState] = useState(initial);
  const posted = useMutation(() => postsApiClient.markStatusPosted(orgId, postId), {
    onSuccess: ({ status }) => setState(status.state),
  });
  const skipped = useMutation(() => postsApiClient.markStatusSkipped(orgId, postId), {
    successMessage: C.skipped,
    onSuccess: ({ status }) => setState(status.state),
  });
  return { state, posted, skipped };
}
