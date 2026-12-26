"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { assistRefusalMessage } from "@server/listing/assist-counts";
import type { AssistUsageDTO } from "@server/listing/assist.types";
import type { VideoGalleryDTO } from "@server/content/video/video.types";
import type { EnsuredProduct } from "@/components/listing/voice/useVoiceNotes";
import { useSignedInUserId } from "@/components/listing/voice/useSignedInUser";
import type { VideoStore } from "@/lib/offline/video-store";
import { shrinkVideo, type MediaTools } from "./useVideoShrink";
import { useVideoPick, PICK } from "./useVideoPick";
import { useVideoUpload, UPLOAD } from "./useVideoUpload";
import { useVideoWatch, WATCH } from "./useVideoWatch";
import { canAddVideo } from "./video-checks";
import { LINE, NO_LINE, type VideoLine } from "./video-line";
import { VIDEO_COPY } from "./video-copy";
import { drawVideoFrame } from "./video-thumbnail";

interface Args {
  orgId: string;
  team: boolean;
  online: boolean;
  /** False for a read-only view: nothing is offered. */
  enabled: boolean;
  productId: string | null;
  ensure: () => Promise<EnsuredProduct>;
  usage: AssistUsageDTO | null;
  /** Photos are already on the product: the link reads "Add a video too" (D1 Partial). */
  hasPhotos: boolean;
  /** The surface's own way on after a refusal: the form's "You can fill it in yourself", none in the chat (it has its own button). */
  wayOn?: string;
  /** For a test: the compression package and the picked file's length. */
  tools?: () => Promise<MediaTools>;
  readDuration?: (file: File) => Promise<number>;
  canShrink?: () => boolean;
  pollMs?: { fast: number; slow: number };
  /** For a test: draws the picked file's small picture. */
  thumbnailOf?: (file: File) => Promise<string | null>;
  /** For a test: the phone's store. */
  store?: VideoStore;
  /** Whether to ask after the product's read now: the chat does so only while its photo sheet is open, so opening it makes no extra call. */
  watch?: boolean;
  /** The draft's gallery and version as the job or a use moved them: the surface adopts both before its next save (D7). */
  onGallery?: (gallery: VideoGalleryDTO) => void;
}

// A failed upload is not being read: tapping the link then must not say so.
const IN_FLIGHT: readonly string[] = [UPLOAD.SHRINKING, UPLOAD.UPLOADING, UPLOAD.PAUSED];

/**
 * Everything "Add a video instead" does beyond drawing (video-input D1-D4): the link and what a tap may be refused for, the
 * sheet's pick, the upload, and the line that follows the read. One composition, so the link, the sheet and the line only render.
 */
export function useVideoAdd(args: Args) {
  const userId = useSignedInUserId();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [sheetNote, setSheetNote] = useState<string | null>(null);
  const [showToBuyers, setShowToBuyers] = useState(false);
  const [sent, setSent] = useState(0);
  // A frame of the picked video, drawn on the phone; null keeps the icon, and nothing waits on it (D4).
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const thumbToken = useRef(0);
  const pick = useVideoPick({ readDuration: args.readDuration, canShrink: args.canShrink });
  const shrink = useCallback((file: File, signal?: AbortSignal) => shrinkVideo(file, args.tools, signal), [args.tools]);
  const upload = useVideoUpload({
    orgId: args.orgId,
    team: args.team,
    userId,
    online: args.online,
    productId: args.productId,
    ensure: args.ensure,
    shrink,
    store: args.store,
    onSent: () => setSent((n) => n + 1),
  });
  // The sheet-only look of the chat goes on once a video is in flight or found, so what is found reaches the shop where it is (D5).
  const [keepWatching, setKeepWatching] = useState(false);
  const { watched, clear } = useVideoWatch({ orgId: args.orgId, team: args.team, productId: args.productId, online: args.online && ((args.watch ?? true) || keepWatching), kick: sent, pollMs: args.pollMs });
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (sent > 0 || watched.kind === WATCH.WATCHING || watched.kind === WATCH.READY) setKeepWatching(true);
  }, [sent, watched.kind]);
  const gallery = watched.read?.gallery ?? null;
  const onGallery = useRef(args.onGallery);
  onGallery.current = args.onGallery;
  useEffect(() => {
    if (gallery) onGallery.current?.(gallery);
  }, [gallery]);

  const phase = upload.view.phase;
  // The read has answered, so the file has done its work: the phone lets go of it (D2).
  const answered = watched.kind === WATCH.READY || watched.kind === WATCH.UNUSABLE;
  useEffect(() => {
    if (answered) void upload.release();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per answer
  }, [answered]);

  const inFlight = IN_FLIGHT.includes(phase) || watched.kind === WATCH.WATCHING || (phase === UPLOAD.SENT && watched.kind === WATCH.NONE && sent > 0);

  const line: VideoLine = useMemo(() => {
    const view = upload.view;
    if (phase === UPLOAD.SHRINKING && !open) return { kind: LINE.SHRINKING };
    if (phase === UPLOAD.UPLOADING) return { kind: LINE.UPLOADING, percent: view.percent, minutes: view.minutes, resumed: view.resumed };
    if (phase === UPLOAD.PAUSED) return { kind: LINE.PAUSED, percent: view.percent };
    if (phase === UPLOAD.FAILED) return { kind: LINE.FAILED, percent: view.percent };
    if (phase === UPLOAD.UNUSABLE) return { kind: LINE.UNUSABLE };
    if (watched.kind === WATCH.COULD_NOT_READ) return { kind: LINE.COULD_NOT_READ };
    if (watched.kind === WATCH.READY) return { kind: LINE.READY };
    // Just sent and not yet looked at: watching, until the first look says otherwise.
    if (watched.kind === WATCH.WATCHING || (phase === UPLOAD.SENT && watched.kind === WATCH.NONE && sent > 0 && !watched.looked)) return { kind: LINE.WATCHING, slow: watched.slow };
    // A failed-final read found when the page opens is old news; only one this visit sent is said (D3 Terminal).
    if (watched.kind === WATCH.UNUSABLE && sent > 0) return { kind: LINE.UNUSABLE };
    return NO_LINE;
  }, [upload.view, phase, watched, open, sent]);

  // The sheet closes when the upload is on its way; a refusal keeps it open with the picked video still in it.
  useEffect(() => {
    if (!open) return;
    if (phase === UPLOAD.UPLOADING || phase === UPLOAD.PAUSED || phase === UPLOAD.FAILED || phase === UPLOAD.SENT) {
      setOpen(false);
      pick.clear();
    }
    if (phase === UPLOAD.REFUSED) setSheetNote(upload.view.message);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts to the phase only
  }, [phase, open]);

  const standing = args.usage?.standing ?? null;
  const refusal = standing ? assistRefusalMessage(standing.reason, { dailyProducts: args.usage?.dailyLimit ?? 0, until: standing.until ? new Date(standing.until) : null }) : null;

  const tap = useCallback(() => {
    if (!canAddVideo()) return setNotice(VIDEO_COPY.link.unsupported);
    if (inFlight) return setNotice(VIDEO_COPY.link.stillRead);
    if (refusal) return setNotice(args.wayOn ? `${refusal} ${args.wayOn}` : refusal);
    setNotice(null);
    setSheetNote(null);
    pick.clear();
    setOpen(true);
  }, [inFlight, refusal, args.wayOn, pick]);

  const close = useCallback(() => {
    if (phase === UPLOAD.SHRINKING) void upload.cancel();
    setOpen(false);
    setSheetNote(null);
    pick.clear();
  }, [phase, upload, pick]);

  const use = useCallback(() => {
    const picked = pick.state.picked;
    if (!picked) return;
    if (!args.online) return setSheetNote(VIDEO_COPY.sheet.offline);
    setSheetNote(null);
    const mine = ++thumbToken.current;
    setThumbnail(null);
    void (args.thumbnailOf ?? drawVideoFrame)(picked.file).then((picture) => {
      if (thumbToken.current === mine) setThumbnail(picture);
    }, () => undefined);
    void upload.submit(picked, showToBuyers);
  }, [pick.state.picked, args.online, args.thumbnailOf, showToBuyers, upload]);

  const choose = useCallback((files: readonly File[]) => {
    setSheetNote(null);
    void pick.pick(files);
  }, [pick]);

  const tryAgain = useCallback(() => {
    if (watched.readId) void upload.restart(watched.readId).then((ok) => ok && setSent((n) => n + 1));
  }, [watched.readId, upload]);

  /** The line's "Try again" after three failed tries, or after a read that failed passing; "Add photos instead" lets go of the line. */
  const lineTryAgain = useCallback(() => (line.kind === LINE.COULD_NOT_READ ? tryAgain() : void upload.tryAgain()), [line.kind, tryAgain, upload]);
  const dismiss = useCallback(() => {
    thumbToken.current += 1;
    setThumbnail(null);
    void upload.dismiss();
    clear();
  }, [upload, clear]);

  return {
    enabled: args.enabled,
    /** "Add a video too" once photos exist. */
    too: args.hasPhotos,
    open,
    notice,
    dismissNotice: () => setNotice(null),
    sheetNote,
    showToBuyers,
    setShowToBuyers,
    pick,
    choose,
    upload,
    line,
    /** The small picture on the line while this phone holds the picked file; null otherwise. */
    thumbnail: line.kind === LINE.NONE ? null : thumbnail,
    working: phase === UPLOAD.SHRINKING,
    inFlight,
    tap,
    close,
    use,
    lineTryAgain,
    dismiss,
    usage: args.usage,
    announceRead: watched.kind === WATCH.READY,
    /** What was found (D5): the read while it is done and unused, or the expired one that says so. */
    found: watched.kind === WATCH.READY || watched.kind === WATCH.EXPIRED ? watched.read : null,
    /** The read was used: D5 and its line are done. */
    used: clear,
    pickPhase: PICK,
  };
}
export type VideoAdd = ReturnType<typeof useVideoAdd>;
