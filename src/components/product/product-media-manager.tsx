/**
 * The product gallery editor: the category's named slots as photo tiles (Front, Back, Detail by
 * default), then the extras — more photographs and any video — as tiles in an order the shop
 * sets, with one photograph the cover (media-library R4, D4). The first photograph is the cover
 * until another is chosen (owner, 2026-12-19, smooth-listing).
 *
 * Tapping an empty tile, or "Add more", opens a small menu of three sources — take a photo,
 * choose from the device, pick from the media library — and what is chosen lands on that tile.
 * The YouTube link sits closed under the tiles.
 *
 * Photographs go browser-to-store against a presigned PUT, never through a function
 * (ADR-0028): a function body is capped at 4.5MB, which one phone photograph clears
 * (FUNCTION_PAYLOAD_TOO_LARGE before any of our code ran). Downscaling therefore happens in
 * the browser (`uploadBatch`), since the server's sharp normalisation never sees these bytes
 * (ADR-0026). Every uploaded photograph is also judged on a small canvas — dark, blurred,
 * small — and the verdict is a banner, never a refusal (spec R8).
 *
 * A picked photo is framed before it is spent (spec R8a, trd D6a): the crop sheet offers a turn
 * and a rectangle, or the photo as it is. A crop is two uploads — the untouched source, then the
 * crop registered as derived from it — and the crop's URL is what the tile carries. Library
 * picks and videos never pass through the sheet.
 *
 * A video is uploaded as picked (video-hosting trd D2): nothing here downscales, crops or judges
 * it, because the worker transcodes it into what a buyer gets. The saved gallery tells a tile
 * its state; one not saved yet, or saved while processing, is asked after until the worker is done.
 * Video is hosted and transcoded ([ADR-0039](../../docs/adr/0039-video-is-stored-in-our-object-store-and-transcoded-by-the-worker.md));
 * a YouTube link stays an embed (its decision 5).
 *
 * Mobile-first (ADR-0015): two tiles across at base, four from md; every control a visible
 * button rather than a hover reveal, and reordering by move-up/move-down because drag-and-drop
 * alone is not an answer on a phone.
 */

"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { useLocalPreviews } from "@/hooks/core/useLocalPreviews";
import { useGalleryVideos } from "@/hooks/product/useVideoStatuses";
import { LazyMediaViewer } from "@/components/shared/LazyMediaViewer";
import { productViewerItem } from "@/components/shared/media-viewer";
import {
  MAX_MEDIA_PER_PRODUCT,
  parseYoutubeRef,
  type ProductMediaDto,
  type ProductMediaInput,
} from "@server/catalog/media";
import { buildImagePath } from "@server/catalog/image-paths";
import { isVideoContentType } from "@server/catalog/video";
import { uploadBatch } from "@/lib/image/upload-batch";
import { uploadVideo } from "@/lib/image/upload-video";
import { downscaleImage } from "@/lib/image/downscale";
import { renderCrop } from "@/lib/image/render-crop";
import type { CropTransform } from "@/lib/image/crop-transform";
import type { UploadEndpoints } from "@/lib/image/upload-endpoints";
import { SHOT_ROLE, unknownSlots, type ShotList, type ShotRole, type ShotSlot } from "@server/catalog/shot-list";
import { judgeCapture, warningsForRole, type CaptureWarning } from "@server/catalog/capture-checks";
import { analyseCapture } from "@/lib/image/capture-checks";
import { MediaLibraryPicker } from "@/components/product/media-library-picker";
import type { MediaAssetDto } from "@server/catalog/media-library.types";
import {
  assignSlotTo,
  clearSlot,
  ensureCover,
  moveExtra,
  orderGallery,
  splitGallery,
  starterSlots,
} from "@/components/product/gallery-order";
import { CaptureBanner } from "@/components/product/capture-banner";
import { useGalleryImprove } from "@/components/product/gallery-improve";
import { FilledTile, SourceTile, type PhotoSource } from "@/components/product/photo-tiles";
import { TileDetails, type TileActions } from "@/components/product/tile-details";
import { CAPACITY_NOTICE, EXTRA_TILE, WAIT_NOTICE, releasePreviews, stillUploading, type QueuedPhoto } from "@/components/product/gallery-queue";
import { MediaThumb } from "@/components/product/media-thumb";
import { YouTubeLinkField } from "@/components/product/youtube-link-field";
import { useYouTubeLinkField } from "@/hooks/product/useYouTubeLinkField";
import { CropDialog } from "@/components/product/crop-dialog";
import { MEDIA_COPY, PRODUCT_VIEWER_COPY } from "./media-copy";
import { SlotSilhouette } from "@/components/product/slot-silhouette";
import { MEDIA_MANAGER_NOTICE_COPY } from "@/components/product/media-copy";

interface ProductMediaManagerProps {
  value: ProductMediaInput[];
  onChange: (media: ProductMediaInput[]) => void;
  /** The register-and-sign and confirm routes — the caller knows whose guard applies. Bytes never reach them. */
  endpoints: UploadEndpoints;
  /**
   * The owning org's code. It is the folder the presign route will sign a path under,
   * so without it there is nothing to ask permission for.
   */
  orgCode?: string;
  /** The product's name — names the stored path instead of the `unnamed-` fallback. */
  identifier?: string;
  /** The named slots this product's category asks for, already resolved up the tree (media-library D4). */
  shotList: ShotList;
  /** The owning org's id, which is what the library picker is scoped by. Without it there is no library to pick from. */
  orgId?: string;
  /**
   * The gallery as last saved, for what the editor cannot know on its own: a hosted video's
   * poster and whether the worker is done with it (video-hosting spec R3, R7). A row not in
   * here was uploaded in this session and is processing.
   */
  savedMedia?: ReadonlyArray<Pick<ProductMediaDto, "ref" | "poster" | "state" | "renditions" | "durationMs">>;
  /** Upload start/end, so "Write it for me" waits (assist A13); `failed` is how many of the last upload's files did not go up. */
  onUploading?: (busy: boolean, failed: number) => void;
  /** The section was left with no photograph: the empty tiles go red and say one is needed. */
  showRequired?: boolean;
  /** The form also offers "Add a video instead": this one is for buyers to watch (video-input D1). */
  videoRead?: boolean;
}

export function ProductMediaManager({
  value,
  onChange,
  endpoints,
  orgCode,
  identifier,
  shotList,
  orgId,
  savedMedia = [],
  onUploading,
  showRequired = false,
  videoRead = false,
}: ProductMediaManagerProps) {
  const media = value ?? [];
  /**
   * The gallery as last committed, read by every write: an upload resolves after renders have
   * moved on, so a write from the captured `media` would drop what landed meanwhile.
   */
  const latest = useRef<ProductMediaInput[]>(media);
  latest.current = media;
  const [isUploading, setIsUploading] = useState(false);
  const [failedCount, setFailedCount] = useState(0);
  useEffect(() => onUploading?.(isUploading, failedCount), [isUploading, failedCount, onUploading]);
  /** The slot whose button shows the spinner; null while the extras upload runs. */
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [uploadingKind, setUploadingKind] = useState<"photo" | "video">("photo");
  const [notice, setNotice] = useState<string | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  /** The slot a library pick lands in; null when the picker was opened from the extras. */
  const [pickerSlot, setPickerSlot] = useState<string | null>(null);
  /** Photos picked and not yet decided on; the sheet shows the first (spec R8a). */
  const [queue, setQueue] = useState<QueuedPhoto[]>([]);
  const queuedIds = useRef(0);
  // Every uploaded photograph's full judgement, keyed by ref; narrowed to its slot's role at
  // render, so a photo moved from a lifestyle slot to a product one shows what it now owes
  // without a second look at the pixels. A dismissal is also by ref, and is for good.
  const [judgements, setJudgements] = useState<Record<string, CaptureWarning[]>>({});
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const slotInputRef = useRef<HTMLInputElement>(null);
  const youTube = useYouTubeLinkField();
  /** The one tile whose source menu is open: a slot's key, "extra", or null. */
  const [menuFor, setMenuFor] = useState<string | null>(null);
  /** Where the next camera or device pick lands; read by the shared file inputs' change handlers. */
  const pickTarget = useRef<string | null>(null);
  const { remember, localPreview } = useLocalPreviews();

  const atCapacity = media.length >= MAX_MEDIA_PER_PRODUCT;
  const photographCount = media.filter((item) => item.kind === "IMAGE").length;
  const { filled, extras } = splitGallery(media, shotList);
  const tileSlots: ShotSlot[] = starterSlots(shotList, filled);
  const current = queue[0] ?? null;

  // A hosted video's state, poster and files: the saved gallery's, or the server's while it is not final.
  const videoStatus = useGalleryVideos(endpoints.videoStatus, media, savedMedia);
  // The full view walks the whole gallery in the order shown: photos, hosted videos and links.
  const [viewing, setViewing] = useState<number | null>(null);
  const view = (ref: string) => setViewing(Math.max(0, media.findIndex((item) => item.ref === ref)));

  const roleOf = (slot: string | null | undefined): ShotRole | null =>
    shotList.find((candidate) => candidate.key === slot)?.role ?? null;
  const warningsFor = (item: ProductMediaInput): CaptureWarning[] =>
    kept.has(item.ref) ? [] : warningsForRole(judgements[item.ref] ?? [], roleOf(item.slot));

  // The array is what `position` is written from, so it is kept in the order the editor shows:
  // filled slots in shot-list order, then the extras as arranged (D4).
  /**
   * Every write goes through here as a function of the latest gallery, never a captured one. The
   * ref moves at once, so two writes in one tick compose; the cap is re-checked on the result.
   */
  const commit = (update: (current: ProductMediaInput[]) => ProductMediaInput[], chosenCover?: string) => {
    // The first photograph is the cover until another is chosen, so the payload is always valid and the
    // shop is never asked for something they did not know was a choice.
    const next = ensureCover(orderGallery(update(latest.current), shotList), chosenCover);
    latest.current = next;
    onChange(next);
  };
  /** Adds what still fits, by the latest gallery; reports whether anything was turned away. */
  const commitAdded = (added: ProductMediaInput[], arrange?: (next: ProductMediaInput[]) => ProductMediaInput[]) => {
    let refused = false;
    commit((current) => {
      const fresh = added.filter(
        (item, index) => added.findIndex((other) => other.ref === item.ref) === index && !current.some((row) => row.ref === item.ref),
      );
      const room = Math.max(0, MAX_MEDIA_PER_PRODUCT - current.length);
      refused = fresh.length > room;
      const next = [...current, ...fresh.slice(0, room)];
      return arrange ? arrange(next) : next;
    });
    if (refused) setNotice(CAPACITY_NOTICE);
    return !refused;
  };

  // A slot key is only meaningful against the category's list, and the server refuses one
  // it does not declare (D4). Changing category therefore turns those photographs back into
  // extras here, where the org member can see it, rather than at submit.
  const slotKeys = shotList.map((slot) => slot.key).join(",");
  useEffect(() => {
    const stale = unknownSlots(media.map((item) => item.slot), shotList);
    if (stale.length === 0) return;
    commit((current) =>
      current.map((item) =>
        item.slot && stale.includes(item.slot) ? { ...item, slot: null } : item,
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the list changes, not on every edit
  }, [slotKeys]);

  // Checks run on the picked file, not the stored copy, and after the photo is already in the
  // gallery: the verdict arrives as a banner when it is ready and holds nothing up (spec R8).
  const judge = async (files: File[], urls: string[]) => {
    await Promise.all(
      files.map(async (file, index) => {
        const frame = await analyseCapture(file);
        if (!frame) return;
        const verdict = judgeCapture({ ...frame, role: null });
        setJudgements((current) => ({ ...current, [urls[index]]: verdict }));
      }),
    );
  };

  const pathFor = (file: File) => buildImagePath("org", file.name, identifier, orgCode);

  const canAdd = (count: number): boolean => {
    if (latest.current.length + count > MAX_MEDIA_PER_PRODUCT) {
      setNotice(CAPACITY_NOTICE);
      return false;
    }
    if (!orgCode) {
      setNotice(MEDIA_MANAGER_NOTICE_COPY.chooseOrg);
      return false;
    }
    return true;
  };

  /**
   * Stored URLs into the gallery. `previews` are the pictures the rows show and `judged` the
   * ones the checks read, both index-aligned with `urls`: for a plain upload both are the file
   * picked, for a crop the row shows the crop while the checks still read the original (D6).
   */
  const place = (urls: string[], previews: File[], judged: File[], targetSlot: string | null) => {
    remember(previews, urls);
    // A repeat upload is answered with the org's existing image (D11), which may already sit
    // in this gallery; commitAdded keeps one item per ref.
    const first = urls.find((url) => !latest.current.some((item) => item.ref === url));
    commitAdded(
      urls.map((url) => ({ kind: "IMAGE" as const, ref: url, isThumbnail: false, slot: null })),
      (next) => (targetSlot && first && next.some((item) => item.ref === first) ? assignSlotTo(next, first, targetSlot) : next),
    );
    void judge(judged, urls);
  };

  const upload = async (files: File[], targetSlot: string | null, judged: File[] = files) => {
    if (files.length === 0 || !canAdd(files.length)) return;

    setIsUploading(true);
    setFailedCount(0);
    setUploadingSlot(targetSlot);
    setUploadingKind("photo");
    setNotice(null);
    setProgress({ done: 0, total: files.length });
    try {
      const { urls: uploadedUrls, failed, firstError, reused } = await uploadBatch(files, {
        endpoints,
        pathFor,
        onProgress: (done, total) => setProgress({ done, total }),
      });

      // Index-aligned with the originals, which is what useLocalPreviews pairs on — and
      // the original is the right preview: it is the picture the org member picked.
      const landed: File[] = [];
      const urls: string[] = [];
      uploadedUrls.forEach((url, index) => {
        if (!url) return;
        landed.push(judged[index]);
        urls.push(url);
      });
      place(urls, landed, landed, targetSlot);

      if (failed.length > 0) {
        setFailedCount(failed.length);
        setNotice(
          `Could not upload ${failed.join(", ")} (${firstError}).` +
            (urls.length > 0 ? " The rest were added." : ""),
        );
      } else if (reused > 0) {
        // Not an error: the org already had these bytes, so they were added from the library.
        setNotice(
          reused === 1
            ? MEDIA_MANAGER_NOTICE_COPY.reusedOne
            : MEDIA_MANAGER_NOTICE_COPY.reusedMany(reused),
        );
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : MEDIA_MANAGER_NOTICE_COPY.uploadFailed);
    } finally {
      setIsUploading(false);
      setUploadingSlot(null);
      setProgress({ done: 0, total: 0 });
    }
  };

  /**
   * A crop is two objects (trd D6a): the untouched picture goes first and becomes the source;
   * the crop follows, registered as derived from it, and is what fills the row. A later surface
   * that needs pixels the crop discarded reaches back to the source; re-cropping costs nothing.
   */
  const uploadCropped = async ({ picked, ready, slot }: QueuedPhoto, transform: CropTransform) => {
    if (!canAdd(1)) return;

    setIsUploading(true);
    setUploadingSlot(slot);
    setUploadingKind("photo");
    setNotice(null);
    // Two objects, one photo: the count the shop sees is the photo, not the uploads.
    setProgress({ done: 0, total: 1 });
    try {
      const source = await uploadBatch([ready], { endpoints, pathFor });
      const sourceUrl = source.urls[0];
      if (!sourceUrl) throw new Error(source.firstError ?? MEDIA_MANAGER_NOTICE_COPY.failed);

      const cropFile = await renderCrop(ready, transform);
      const sourceAssetId = source.assetIds[0];
      const derived = await uploadBatch([cropFile], {
        endpoints,
        pathFor,
        derivedFrom: sourceAssetId ? { assetId: sourceAssetId, transform } : undefined,
      });
      const cropUrl = derived.urls[0];
      if (!cropUrl) throw new Error(derived.firstError ?? MEDIA_MANAGER_NOTICE_COPY.failed);

      place([cropUrl], [cropFile], [picked], slot);
      if (derived.reused) setNotice(MEDIA_MANAGER_NOTICE_COPY.reusedCrop);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : MEDIA_MANAGER_NOTICE_COPY.uploadFailed);
    } finally {
      setIsUploading(false);
      setUploadingSlot(null);
      setProgress({ done: 0, total: 0 });
    }
  };

  /**
   * Videos go up as picked, one after another (video-hosting trd D2): no sheet, no downscale, no
   * judgement — the worker makes the playable sizes. Each row is added the moment its upload
   * lands, marked processing, and the product can be saved meanwhile (spec R3).
   */
  const uploadVideos = async (files: File[]) => {
    if (files.length === 0 || !canAdd(files.length)) return;
    setIsUploading(true);
    setUploadingSlot(null);
    setUploadingKind("video");
    setNotice(null);
    setProgress({ done: 0, total: files.length });
    const landed: string[] = [];
    const failed: string[] = [];
    let firstError: string | null = null;
    try {
      for (const [index, file] of files.entries()) {
        try {
          const result = await uploadVideo(file, { endpoints, pathFor });
          landed.push(result.url);
        } catch (error) {
          failed.push(file.name);
          firstError ??= error instanceof Error ? error.message : MEDIA_MANAGER_NOTICE_COPY.failed;
        }
        setProgress({ done: index + 1, total: files.length });
      }
      if (landed.length > 0) {
        commitAdded(landed.map((url) => ({ kind: "VIDEO" as const, ref: url, isThumbnail: false, slot: null })));
      }
      if (failed.length > 0) {
        setNotice(`Could not upload ${failed.join(", ")} (${firstError}).` + (landed.length > 0 ? " The rest were added." : ""));
      }
    } finally {
      setIsUploading(false);
      setProgress({ done: 0, total: 0 });
    }
  };

  /**
   * A pick opens the crop sheet rather than uploading (spec R8a). Each photo is reduced first,
   * one at a time, so the rectangle is measured on the picture that will be stored as the source.
   */
  const queueForCrop = async (files: File[], targetSlot: string | null) => {
    if (files.length === 0 || !canAdd(files.length)) return;
    setNotice(null);
    const queued: QueuedPhoto[] = [];
    for (const picked of files) {
      queuedIds.current += 1;
      const ready = await downscaleImage(picked);
      queued.push({
        id: String(queuedIds.current),
        picked,
        ready,
        previewUrl: URL.createObjectURL(ready),
        slot: targetSlot,
      });
    }
    setQueue((current) => [...current, ...queued]);
  };

  const dequeue = (ids: string[]) =>
    setQueue((current) => {
      const [leaving, staying] = [
        current.filter((item) => ids.includes(item.id)),
        current.filter((item) => !ids.includes(item.id)),
      ];
      releasePreviews(leaving);
      return staying;
    });

  const acceptAsIs = async () => {
    if (!current) return;
    await upload([current.ready], current.slot, [current.picked]);
    dequeue([current.id]);
  };

  const acceptCrop = async (transform: CropTransform) => {
    if (!current) return;
    await uploadCropped(current, transform);
    dequeue([current.id]);
  };

  // Only ever offered from a multi-file pick, which the extras input alone allows: every queued
  // photo is an extra.
  const acceptAllAsIs = async () => {
    const rest = queue;
    if (rest.length === 0) return;
    await upload(rest.map((item) => item.ready), null, rest.map((item) => item.picked));
    dequeue(rest.map((item) => item.id));
  };

  const handleExtrasFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    // Cleared at once so picking the same file again still fires a change.
    event.target.value = "";
    // One input, two paths (video-hosting R1): a video is sent as it is, a photo is framed first.
    const videos = files.filter((file) => isVideoContentType(file.type));
    const photos = files.filter((file) => !isVideoContentType(file.type));
    if (photos.length > 0) void queueForCrop(photos, null);
    if (videos.length > 0) void uploadVideos(videos);
  };

  const addVideo = (link: string) => {
    const ref = parseYoutubeRef(link);
    const refusal = atCapacity
      ? CAPACITY_NOTICE
      : !ref
        ? MEDIA_MANAGER_NOTICE_COPY.notYouTube
        : media.some((item) => item.kind === "YOUTUBE" && item.ref === ref)
          ? MEDIA_MANAGER_NOTICE_COPY.duplicateVideo
          : null;
    setNotice(refusal);
    if (refusal || !ref) return false;
    commitAdded([{ kind: "YOUTUBE", ref, isThumbnail: false, slot: null }]);
    return true;
  };

  const openPicker = (slot: string | null) => {
    setPickerSlot(slot);
    setIsPickerOpen(true);
  };

  const setPickerOpen = (open: boolean) => {
    setIsPickerOpen(open);
    if (!open) setPickerSlot(null);
  };

  // A library pick is a reference to bytes that already exist: nothing uploads, nothing is
  // re-checked — they were judged when first uploaded — and the row is linked to its asset by
  // URL on save (media-library trd D1).
  const pickFromLibrary = (asset: MediaAssetDto) => {
    if (atCapacity) {
      setNotice(CAPACITY_NOTICE);
      return;
    }
    if (media.some((item) => item.ref === asset.ref)) return;
    setNotice(null);
    const picked: ProductMediaInput = {
      kind: asset.kind === "VIDEO_EMBED" ? "YOUTUBE" : asset.kind === "VIDEO" ? "VIDEO" : "IMAGE",
      ref: asset.ref,
      isThumbnail: false,
      slot: null,
    };
    const slot = pickerSlot;
    commitAdded([picked], (next) => (slot && picked.kind === "IMAGE" ? assignSlotTo(next, picked.ref, slot) : next));
    if (slot && picked.kind === "IMAGE") {
      // A slot holds one photograph, so the pick is the end of the errand.
      setPickerOpen(false);
    } else if (slot) {
      setNotice("A video is always an extra, so it was added below the slots");
    }
  };

  const unpickFromLibrary = (asset: MediaAssetDto) => remove(asset.ref);

  // The cover can be removed: the first photograph left takes over (ensureCover), so the old
  // "choose another cover first" refusal is gone with the field it protected.
  const remove = (ref: string) => {
    setNotice(null);
    commit((current) => current.filter((item) => item.ref !== ref));
  };

  const move = (ref: string, delta: 1 | -1) => {
    setNotice(null);
    // Reordering moves nothing but position: the cover flag travels with its item, so
    // the card is untouched by a gallery rearrangement (R16).
    const next = moveExtra(latest.current, ref, delta, shotList);
    latest.current = next;
    onChange(next);
  };

  const setCover = (ref: string) => {
    setNotice(null);
    commit((current) => current.map((item) => ({ ...item, isThumbnail: item.ref === ref })), ref);
  };

  const assignSlot = (ref: string, slot: string) => {
    setNotice(null);
    commit((current) => assignSlotTo(current, ref, slot));
  };

  const moveToExtra = (ref: string) => {
    setNotice(null);
    commit((current) => clearSlot(current, ref));
  };

  const describe = (ref: string, description: string) => {
    commit((current) => current.map((item) => (item.ref === ref ? { ...item, description } : item)));
  };

  const keep = (ref: string) => setKept((current) => new Set(current).add(ref));

  const { openImprove, openStyled, dialogs } = useGalleryImprove((sourceRef, resultRef) =>
    commit((current) => current.map((item) => (item.ref === sourceRef ? { ...item, ref: resultRef } : item))),
  );

  // A tile is never disabled (product-form Q36, ADR-0053): at the cap, or while an upload runs, a
  // tap says why instead of opening its menu.
  const openMenu = (key: string, open: boolean) => {
    if (!open) return setMenuFor((now) => (now === key ? null : now));
    if (isUploading) return setNotice(WAIT_NOTICE);
    if (atCapacity) return setNotice(CAPACITY_NOTICE);
    setMenuFor(key);
  };

  /**
   * Each choice drives a control the editor already had, aimed at the tile it was chosen on: the
   * camera and device inputs are shared, so the target is remembered for their change handlers.
   */
  const chooseSource = (key: string, source: PhotoSource) => {
    setMenuFor(null);
    const slot = key === EXTRA_TILE ? null : key;
    pickTarget.current = slot;
    if (source === "camera") cameraInputRef.current?.click();
    else if (source === "device") (slot ? slotInputRef : fileInputRef).current?.click();
    else openPicker(slot);
  };

  // The "Add more" tile shows every extras upload, a video's included; a slot only its own photograph.
  const uploadingText = (target: string | null) =>
    isUploading && uploadingSlot === target
      ? progress.total > 1
        ? MEDIA_COPY.manager.uploadingCount(progress.done, progress.total)
        : MEDIA_COPY.manager.uploading
      : null;

  const handleSlotFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    // A slot holds one photograph, so only the first pick is used.
    if (files.length > 0 && !isVideoContentType(files[0].type)) void queueForCrop([files[0]], pickTarget.current);
  };

  const handleCameraSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (files.length > 0) void queueForCrop(files.slice(0, 1), pickTarget.current);
  };

  const actionsFor = (item: ProductMediaInput, slot: ShotSlot | null): TileActions => ({
    onDescribe: (description) => describe(item.ref, description),
    onRemove: () => remove(item.ref),
    onMoveToExtra: slot ? () => moveToExtra(item.ref) : undefined,
    onAssignSlot: slot ? undefined : (key) => assignSlot(item.ref, key),
    onMove: slot ? undefined : (delta) => move(item.ref, delta),
    onImprove:
      orgId && item.kind === "IMAGE" && slot?.role !== SHOT_ROLE.LABEL
        ? (tool) => openImprove({ ref: item.ref, slot: slot?.key ?? null, slotRole: slot?.role ?? null }, tool)
        : undefined,
    onImproveAi:
      orgId && item.kind === "IMAGE" && slot?.role !== SHOT_ROLE.LABEL
        ? () => openStyled({ ref: item.ref, slot: slot?.key ?? null, slotRole: slot?.role ?? null })
        : undefined,
  });

  const thumbFor = (item: ProductMediaInput) => (
    <MediaThumb item={item} tile preview={localPreview(item.ref)} poster={videoStatus(item)?.poster ?? null} onView={() => view(item.ref)} />
  );

  const banners = [
    ...tileSlots.flatMap((slot) => {
      const item = filled.get(slot.key);
      return item && warningsFor(item).length > 0 ? [{ item, slot }] : [];
    }),
    ...extras.flatMap((item) => (warningsFor(item).length > 0 ? [{ item, slot: null }] : [])),
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" role="list" aria-label={MEDIA_COPY.manager.slots}>
        {tileSlots.map((slot) => {
          const item = filled.get(slot.key) ?? null;
          return (
            <div key={slot.key} role="listitem">
              {item ? (
                <FilledTile
                  item={item}
                  name={slot.label}
                  label={slot.label.toLowerCase()}
                  thumb={thumbFor(item)}
                  onMakeCover={() => setCover(item.ref)}
                  details={<TileDetails item={item} label={slot.label.toLowerCase()} slotLabel={slot.label} shotList={shotList} actions={actionsFor(item, slot)} />}
                />
              ) : (
                <SourceTile
                  name={slot.label}
                  label={MEDIA_COPY.tiles.addTitle(slot.label.toLowerCase())}
                  description={slot.hint}
                  visual={<SlotSilhouette role={slot.role} className="size-10" />}
                  open={menuFor === slot.key}
                  onOpenChange={(open) => openMenu(slot.key, open)}
                  onChoose={(source) => chooseSource(slot.key, source)}
                  canUseLibrary={!!orgId}
                  busyText={uploadingText(slot.key)}
                  required={showRequired && photographCount === 0}
                />
              )}
            </div>
          );
        })}
        {extras.map((item, index) => {
          const isVideo = item.kind !== "IMAGE";
          const label = `${isVideo ? "video" : "extra photo"} ${index + 1}`;
          return (
            <div key={`${item.kind}-${item.ref}`} role="listitem">
              <FilledTile
                item={item}
                name={isVideo ? MEDIA_COPY.rows.video : MEDIA_COPY.rows.extraPhoto}
                label={label}
                thumb={thumbFor(item)}
                status={videoStatus(item)?.state ?? null}
                onMakeCover={() => setCover(item.ref)}
                details={<TileDetails item={item} label={label} slotLabel={null} shotList={shotList} actions={actionsFor(item, null)} />}
              />
            </div>
          );
        })}
        <div role="listitem">
          <SourceTile
            name={MEDIA_COPY.tiles.addMore}
            label={MEDIA_COPY.tiles.addMore}
            visual={<Icon name="add" size="lg" />}
            open={menuFor === EXTRA_TILE}
            onOpenChange={(open) => openMenu(EXTRA_TILE, open)}
            onChoose={(source) => chooseSource(EXTRA_TILE, source)}
            canUseLibrary={!!orgId}
            busyText={uploadingText(null)}
            accent
          />
        </div>
      </div>

      {showRequired && photographCount === 0 && (
        <p role="alert" className="text-small text-destructive">
          {MEDIA_COPY.tiles.requiredPhoto}
        </p>
      )}
      {notice && (
        <p role="alert" className="text-small text-destructive">
          {notice}
        </p>
      )}
      {/* Uploads run in the background and "Next" still works (product-form ux "Slow"). */}
      {isUploading && progress.total - progress.done > 0 && (
        <p role="status" className="text-small text-muted-foreground">
          {stillUploading(progress.total - progress.done, uploadingKind)}
        </p>
      )}

      {/* What a processing or failed hosted video means, once, where a tile has no room to say it. */}
      {extras.some((item) => videoStatus(item)?.state === "processing") && (
        <p className="text-caption text-muted-foreground">{MEDIA_COPY.rows.processingHint}</p>
      )}
      {extras.some((item) => videoStatus(item)?.state === "failed") && (
        <p className="text-caption text-muted-foreground">{MEDIA_COPY.rows.failedHint}</p>
      )}

      {banners.length > 0 && (
        <div className="space-y-3">
          {banners.map(({ item, slot }) => (
            <CaptureBanner
              key={item.ref}
              warnings={warningsFor(item)}
              onRemove={() => remove(item.ref)}
              onKeep={() => keep(item.ref)}
              onImprove={
                orgId && slot?.role !== SHOT_ROLE.LABEL
                  ? (tool) => openImprove({ ref: item.ref, slot: slot?.key ?? null, slotRole: slot?.role ?? null }, tool)
                  : undefined
              }
            />
          ))}
        </div>
      )}

      <section aria-label={MEDIA_COPY.manager.youtubeToggle}>
        <YouTubeLinkField {...youTube.field} onAdd={addVideo} hint={videoRead ? MEDIA_COPY.manager.buyersHint : undefined} />

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          onChange={handleExtrasFileSelect}
          className="hidden"
        />
        {/* A slot's own picker: one photograph, never a video. */}
        <input ref={slotInputRef} type="file" accept="image/*" onChange={handleSlotFileSelect} className="hidden" data-testid="slot-input" />
        {/* The phone's camera, straight into the same path a picked photo takes. */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleCameraSelect}
          className="hidden"
          data-testid="camera-input"
        />
      </section>

      {orgId && (
        <MediaLibraryPicker
          orgId={orgId}
          open={isPickerOpen}
          onOpenChange={setPickerOpen}
          taken={new Set(media.map((item) => item.ref))}
          onPick={pickFromLibrary}
          onUnpick={unpickFromLibrary}
        />
      )}

      {dialogs({ orgId, orgCode })}

      <LazyMediaViewer
        items={media.map((item) => productViewerItem({ kind: item.kind, ref: item.ref, ...videoStatus(item) }))}
        index={viewing}
        onIndexChange={setViewing}
        onClose={() => setViewing(null)}
        itemLabel={(n, total) => PRODUCT_VIEWER_COPY.slide(identifier || MEDIA_COPY.manager.fullViewAlt, n, total)}
        title={identifier || MEDIA_COPY.manager.fullViewAlt}
        videoCopy={{ processingTitle: MEDIA_COPY.rows.processing, processingHint: MEDIA_COPY.rows.processingHint, failed: MEDIA_COPY.rows.failedHint }}
      />

      <CropDialog
        photo={current ? { id: current.id, src: current.previewUrl } : null}
        remaining={Math.max(0, queue.length - 1)}
        busy={isUploading}
        onUseAsIs={() => void acceptAsIs()}
        onUseCrop={(transform) => void acceptCrop(transform)}
        onUseAllAsIs={() => void acceptAllAsIs()}
        onCancel={() =>
          setQueue((pending) => {
            releasePreviews(pending);
            return [];
          })
        }
      />

      {photographCount > 0 && (
        <p className="text-caption text-muted-foreground">{MEDIA_MANAGER_NOTICE_COPY.progress(media.length, MAX_MEDIA_PER_PRODUCT)}</p>
      )}
    </div>
  );
}
