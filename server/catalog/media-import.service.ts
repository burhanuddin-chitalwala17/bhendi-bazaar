import { DomainError } from "@server/shared/domain-error";
import { sha256Hex } from "@server/shared/hash";

import { buildImagePath } from "./image-paths";
import { normalizeImage } from "./image-upload";
import { mediaAssetRepository } from "./media-asset.repository";
import { mediaAssetService } from "./media-asset.service";
import { MediaAssetKind } from "@prisma/client";
import { publicUrlFor, putObject } from "./object-store";
import { VIDEO_CONTENT_TYPES, isVideoContentType } from "./video";
import { orgRepository } from "./org.repository";

/**
 * A photo copied from elsewhere into the shop's library (product-merge D6): downloaded, normalised
 * as an upload is, stored in our object store (ADR-0028) and recorded, once per content hash.
 * The caller decides which hosts it trusts; this takes only https and only images, within limits.
 */

const TIMEOUT_MS = 15_000;
const MAX_BYTES = 15 * 1024 * 1024;

/** A copy that failed for a reason the shop can act on by trying again or adding a photo. */
export class PhotoImportError extends DomainError {
  constructor() {
    super("Couldn't copy that photo.", { status: 502 });
    this.name = "PhotoImportError";
  }
}

async function download(url: string): Promise<Buffer> {
  if (!url.startsWith("https://")) throw new PhotoImportError();
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "error", cache: "no-store" });
  } catch {
    throw new PhotoImportError();
  }
  const type = response.headers.get("content-type") ?? "";
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (!response.ok || !type.startsWith("image/") || declared > MAX_BYTES) throw new PhotoImportError();
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES) throw new PhotoImportError();
  return bytes;
}

export const mediaImportService = {
  /** The stored URL of the copy, an existing one when the shop already has the same photo. */
  async fromUrl(orgId: string, uploaderId: string | null, url: string): Promise<string> {
    const raw = await download(url);
    const image = await normalizeImage(new File([new Uint8Array(raw)], "marketplace-photo", { type: "image/jpeg" })).catch(() => {
      throw new PhotoImportError();
    });
    const hash = sha256Hex(image.body);
    const existing = await mediaAssetRepository.findReadyByHash(orgId, hash);
    if (existing) return existing.ref;
    const [org] = await orgRepository.findSummaries([orgId]);
    const path = buildImagePath("org", `marketplace-photo.${image.extension}`, "marketplace", org?.code ?? orgId);
    await putObject(path, image.body, image.contentType);
    const asset = await mediaAssetService.recordServerUpload({
      orgId,
      uploaderId,
      pathname: path,
      contentType: image.contentType,
      bytes: image.body.byteLength,
      width: image.width,
      height: image.height,
      contentHash: hash,
    });
    return asset.ref;
  },

  /**
   * A frame of the shop's own video, copied into its library as a photograph (video-input D6): normalised as an upload is, stored,
   * recorded once per content hash, so a retry of the same frame is the same asset. Returns the asset's id and stored URL.
   */
  async fromFrame(orgId: string, uploaderId: string | null, bytes: Buffer): Promise<{ assetId: string; ref: string }> {
    const image = await normalizeImage(new File([new Uint8Array(bytes)], "video-frame", { type: "image/jpeg" })).catch(() => {
      throw new PhotoImportError();
    });
    const hash = sha256Hex(image.body);
    const existing = await mediaAssetRepository.findReadyByHash(orgId, hash);
    if (existing) return { assetId: existing.id, ref: existing.ref };
    const [org] = await orgRepository.findSummaries([orgId]);
    const path = buildImagePath("org", `video-frame.${image.extension}`, "video", org?.code ?? orgId);
    await putObject(path, image.body, image.contentType);
    const asset = await mediaAssetService.recordServerUpload({ orgId, uploaderId, pathname: path, contentType: image.contentType, bytes: image.body.byteLength, width: image.width, height: image.height, contentHash: hash });
    return { assetId: asset.id, ref: asset.ref };
  },

  /**
   * A video the shop chose to show buyers, copied into its library as a hosted video and sent to the transcode job as an upload is
   * (video-input D7, ADR-0039). One asset per content hash, so a retry after a crash finds the first and never imports twice.
   */
  async importVideo(orgId: string, uploaderId: string | null, bytes: Buffer, mime: string): Promise<{ assetId: string; ref: string }> {
    if (!isVideoContentType(mime)) throw new DomainError(`A video must be one of: ${VIDEO_CONTENT_TYPES.join(", ")}.`);
    const hash = sha256Hex(bytes);
    const existing = await mediaAssetRepository.findReadyByHash(orgId, hash);
    if (existing) return { assetId: existing.id, ref: existing.ref };
    const [org] = await orgRepository.findSummaries([orgId]);
    const path = buildImagePath("org", `video.${mime === "video/webm" ? "webm" : mime === "video/quicktime" ? "mov" : "mp4"}`, "video", org?.code ?? orgId);
    await putObject(path, bytes, mime);
    const pending = await mediaAssetRepository.createPending({ orgId, uploaderId, ref: publicUrlFor(path), objectKey: path, mimeType: mime, bytes: bytes.byteLength, kind: MediaAssetKind.VIDEO, contentHash: hash });
    // The same step an uploaded video takes: PROCESSING and its `media.transcode` job in one transaction.
    await mediaAssetService.confirmUpload({ assetId: pending.id, orgId });
    return { assetId: pending.id, ref: pending.ref };
  },

  /** The stored URL of one of the shop's own assets, or null (video-input D6: the shown video's link for a form on a product on sale). */
  async refOf(orgId: string, assetId: string): Promise<string | null> {
    const asset = await mediaAssetRepository.findById(assetId);
    return asset && asset.orgId === orgId ? asset.ref : null;
  },
};
