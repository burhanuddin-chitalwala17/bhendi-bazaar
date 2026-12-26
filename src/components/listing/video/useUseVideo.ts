"use client";

import { useCallback, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { OFFLINE_MESSAGE } from "@/lib/api-client";
import { VIDEO_REASON_PATH, VIDEO_USE_PROBLEM } from "@server/content/video/video.constants";
import type { VideoGalleryDTO, VideoUseDTO } from "@server/content/video/video.types";
import { videoApiClient, type VideoUseBody } from "./videoApiClient";

/** Why "Write it for me" on what was found did not go (ux.md D5 Refused, Stale, Retryable). */
export const USE = {
  IDLE: "idle",
  ALREADY_USED: "already_used",
  EXPIRED: "expired",
  NOT_READ: "not_read",
  OFFLINE: "offline",
  FAILED: "failed",
} as const;
export type UseKind = (typeof USE)[keyof typeof USE];
export interface UseState {
  kind: UseKind;
  /** The server's own words for a refusal that waits on something (the shown copy being made). */
  message?: string;
}

/** What a refused use means for the screen. Pure. */
export function problemOfUse(error: unknown): UseState {
  if (!(error instanceof ApiError)) return { kind: USE.FAILED };
  const reason = error.details.find((detail) => detail.path === VIDEO_REASON_PATH)?.message;
  if (reason === VIDEO_USE_PROBLEM.ALREADY_USED) return { kind: USE.ALREADY_USED };
  if (reason === VIDEO_USE_PROBLEM.EXPIRED) return { kind: USE.EXPIRED };
  if (reason === VIDEO_USE_PROBLEM.NOT_READ) return { kind: USE.NOT_READ, message: error.message };
  if (error.status === 0 && error.message === OFFLINE_MESSAGE) return { kind: USE.OFFLINE };
  return { kind: USE.FAILED };
}

/** Use what was found (video-input D6): one call at a time; its answer or why it was refused. Nothing is charged. */
export function useUseVideo(args: { orgId: string; team: boolean; productId: string; onGallery?: (gallery: VideoGalleryDTO) => void }) {
  const [state, setState] = useState<UseState>({ kind: USE.IDLE });
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const latest = useRef(args);
  latest.current = args;

  /** The answer, or null when it was refused (the state says why) or one is already out. */
  const use = useCallback(async (readId: string, body: VideoUseBody): Promise<VideoUseDTO | null> => {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    setState({ kind: USE.IDLE });
    const { orgId, productId, team } = latest.current;
    try {
      return await videoApiClient.use(orgId, productId, readId, body, team);
    } catch (error) {
      const problem = problemOfUse(error);
      setState(problem);
      // The other device's use added frames this one has not seen: read the draft's gallery and version now, so the next autosave
      // claims the right version and the gallery shows them without waiting for the poll (D7).
      if (problem.kind === USE.ALREADY_USED) {
        try {
          const fresh = await videoApiClient.read(orgId, productId, readId, team);
          if (fresh?.gallery) latest.current.onGallery?.(fresh.gallery);
        } catch {
          // The poll finds it within half a minute; the card already says what happened.
        }
      }
      return null;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  return { state, busy, use, clear: useCallback(() => setState({ kind: USE.IDLE }), []) };
}
export type UseVideo = ReturnType<typeof useUseVideo>;
