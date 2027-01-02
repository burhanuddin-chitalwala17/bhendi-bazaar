"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { orgUploadEndpoints, teamUploadEndpoints } from "@/lib/image/upload-endpoints";
import { browserBackend, createDraftStore, waitingKey } from "@/lib/offline/draft-store";
import { useWaitingPhotos, TILE_STATUS } from "@/components/shared/forms/product/useWaitingPhotos";
import { buildImagePath } from "@server/catalog/image-paths";
import type { ProductMediaInput } from "@server/catalog/media";
import { judgePhoto, MAX_PHOTOS, photoNote } from "./chat-photos";
import type { ChatDraft } from "./useChatDraft";
import type { CaptureWarning } from "@server/catalog/capture-checks";
import { chatMediaOf } from "@/components/listing/video/video-use";
import type { VideoGalleryDTO } from "@server/content/video/video.types";

interface Args {
  orgId: string;
  orgCode: string | null;
  team: boolean;
  online: boolean;
  draft: ChatDraft;
}

/**
 * The photos the photo sheet takes (listing-chat C2): each is kept on the phone, goes up when there is a connection (offline,
 * it waits and says so), and lands on the draft's gallery, which the first one makes (R1). The quality note is the phone's
 * own look and nothing else (Q10).
 */
export function useChatPhotos({ orgId, orgCode, team, online, draft }: Args) {
  const store = useMemo(() => createDraftStore(browserBackend()), []);
  const [landed, setLanded] = useState<string[]>([]);
  const landedRef = useRef<string[]>([]);
  /** The gallery as the server last said it stood, whole. */
  const adopted = useRef<ProductMediaInput[]>([]);
  const [verdicts, setVerdicts] = useState<Array<CaptureWarning[] | null>>([]);
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const [saveFailed, setSaveFailed] = useState(false);
  const queueKey = draft.productId ?? waitingKey(orgId);
  // What waited for a draft that did not exist yet now waits under the id it was given.
  const movedTo = useRef<string | null>(null);
  useEffect(() => {
    if (!draft.productId || movedTo.current === draft.productId) return;
    movedTo.current = draft.productId;
    void store.move(waitingKey(orgId), draft.productId);
  }, [draft.productId, orgId, store]);

  /** Pictures that reached the draft's gallery: the shop's own, or ones we made and they kept. */
  const keep = useCallback(
    (urls: string[]) => {
      const next = [...landedRef.current, ...urls.filter((url) => !landedRef.current.includes(url))].slice(0, MAX_PHOTOS);
      landedRef.current = next;
      setLanded(next);
      // What the server added (a use's frames, a shown video) is kept with its kind, slot and cover: a save replaces the whole gallery.
      const media = chatMediaOf(adopted.current, next);
      // No draft yet: the photos wait here until Write it for me makes one with them (commit).
      if (!draft.idNow()) return;
      // One save at a time, in the order the photos landed.
      saving.current = saving.current
        .then(() => draft.keepMedia(media))
        .then(() => setSaveFailed(false))
        .catch(() => setSaveFailed(true));
    },
    [draft],
  );

  const waiting = useWaitingPhotos({
    store,
    queueKey,
    online,
    endpoints: useMemo(() => (team ? teamUploadEndpoints(orgId) : orgUploadEndpoints(orgId)), [orgId, team]),
    pathFor: (file) => buildImagePath("org", file.name, null, orgCode),
    onUploaded: (urls) => keep(urls),
  });

  const add = useCallback(
    async (files: File[]) => {
      const room = Math.max(0, MAX_PHOTOS - landedRef.current.length - waiting.tiles.length);
      const picked = files.slice(0, room);
      void Promise.all(picked.map((file) => judgePhoto(file).catch(() => null))).then((found) => setVerdicts((current) => [...current, ...found]));
      await waiting.add(picked);
    },
    [waiting],
  );

  /**
   * The server added to the draft's gallery (a use's frames): the photos here are the gallery's own, and the version the next save
   * claims is the one it moved to, so the chat's save of a later photo neither conflicts nor drops them (video-input D7).
   */
  const adoptGallery = useCallback(
    (gallery: VideoGalleryDTO) => {
      if (gallery.version <= draft.versionRef.current) return;
      draft.versionRef.current = gallery.version;
      adopted.current = gallery.media.map((item) => ({ kind: item.kind, ref: item.ref, isThumbnail: item.isThumbnail, slot: item.slot }));
      const images = gallery.media.filter((item) => item.kind === "IMAGE").map((item) => item.ref);
      const next = [...images, ...landedRef.current.filter((url) => !images.includes(url))].slice(0, MAX_PHOTOS);
      landedRef.current = next;
      setLanded(next);
    },
    [draft],
  );

  /** The draft, made now with every photo that landed if there is none yet: what Write it for me and a typed name start. */
  const commit = useCallback(async (fields: { name?: string } = {}): Promise<string> => {
    const id = draft.idNow();
    if (id) return id;
    return await draft.ensure({ ...fields, media: chatMediaOf(adopted.current, landedRef.current) });
  }, [draft]);

  const tiles = waiting.tiles;
  const uploading = tiles.filter((t) => t.status === TILE_STATUS.UPLOADING || t.status === TILE_STATUS.WAITING).length;
  const failed = tiles.filter((t) => t.status === TILE_STATUS.FAILED).length;
  return {
    landed,
    tiles,
    add,
    retry: waiting.retry,
    remove: waiting.remove,
    dismiss: waiting.dismiss,
    uploading,
    failed,
    saveFailed,
    adoptGallery,
    keep,
    commit,
    /** What has landed this instant, for an ask made in the same tick as a gallery adoption. */
    landedNow: () => landedRef.current.length,
    /** Resolves once every landed photo is on the draft: what Write it for me needs before it asks. */
    settled: () => saving.current,
    count: landed.length + tiles.filter((t) => t.status !== TILE_STATUS.REFUSED).length,
    note: photoNote(landed.length + tiles.filter((t) => t.status !== TILE_STATUS.REFUSED).length, verdicts),
    full: landed.length + tiles.length >= MAX_PHOTOS,
  };
}
export type ChatPhotos = ReturnType<typeof useChatPhotos>;
