import sharp from "sharp";
import { MediaAssetKind, MediaAssetSource, type Prisma } from "@prisma/client";
import { DomainError, NotFoundError } from "@server/shared/domain-error";
import { sha256Hex } from "@server/shared/hash";
import { deleteObject, getObject, publicBaseUrl, publicUrlFor, putObject } from "@server/catalog/object-store";
import { mediaAssetRepository } from "@server/catalog/media-asset.repository";
import { inheritAiMark } from "@server/catalog/media-library.types";

/** A picture may only be derived from one of this org's own stored photographs. */
async function assertDerivableSource(orgId: string, sourceAssetId: string) {
  const source = await mediaAssetRepository.findById(sourceAssetId);
  if (!source || source.orgId !== orgId || source.kind !== MediaAssetKind.IMAGE || !source.objectKey) {
    throw new NotFoundError("Source image not found");
  }
  // Narrowed for the caller that names the derivative beside it: the check above is what makes
  // this true, and the type should say so rather than each caller asserting it again.
  return { ...source, objectKey: source.objectKey };
}

/** The storage seam of the media service: loose objects, public URLs, and derived bytes adopted as assets. */
export const mediaStorageService = {
  /**
   * Bytes nobody owns yet — a proposal awaiting a decision — at a key the caller names, with no
   * record: the record comes only if the proposal is kept (image-enhancement trd D1). Returns the
   * public URL, which is how a compare view shows it.
   */
  async putLooseObject(key: string, bytes: Buffer, contentType: string): Promise<string> {
    return await putObject(key, bytes, contentType);
  },

  /** A loose object's bytes, for a retried run replaying what it already paid for (generation-foundation trd D6). */
  async readLooseObject(key: string): Promise<Buffer> {
    return await getObject(key);
  },

  async deleteLooseObject(key: string): Promise<void> {
    await deleteObject(publicUrlFor(key));
  },

  /** Where the browser fetches a stored key from; the one spelling of that outside this domain. */
  publicUrlOf(key: string): string {
    return publicUrlFor(key);
  },

  /**
   * Where stored objects are publicly readable from, with no key. Another domain needs it only to
   * ask *what kind of host* that is — an image host that can transform a picture on delivery is not
   * the same as a bare bucket — which is a question about the store and so is answered here.
   */
  publicBaseUrl(): string {
    return publicBaseUrl();
  },

  /**
   * Adopt bytes made from one of the org's photographs (image-enhancement trd D1): the object at
   * `fromKey` is copied beside its source under `fileSuffix`, measured and hashed, and recorded as
   * a READY DERIVED image carrying the transform that made it. The source is never altered
   * (media-library R3). The same bytes already held by this org are answered with that asset (D11),
   * which is also what makes a repeated acceptance harmless.
   */
  async registerDerivedObject(input: {
    orgId: string;
    uploaderId: string | null;
    sourceAssetId: string;
    fromKey: string;
    /** `<tool>-<id>.webp` — appended to the source's path, minus its extension. */
    fileSuffix: string;
    contentType: string;
    transform: Prisma.InputJsonValue;
  }): Promise<{ id: string; ref: string }> {
    // Whose source it is decides before any bytes move: fetching first would spend a read on a
    // request that was never going to be allowed.
    await assertDerivableSource(input.orgId, input.sourceAssetId);
    return await mediaStorageService.registerDerivedBytes({ ...input, bytes: await getObject(input.fromKey) });
  },

  /**
   * The same adoption for bytes already in hand — a crop made here rather than proposed elsewhere.
   * One tail for both, so a derived image is measured, hashed and recorded exactly one way.
   */
  async registerDerivedBytes(input: {
    orgId: string;
    uploaderId: string | null;
    sourceAssetId: string;
    bytes: Buffer;
    fileSuffix: string;
    contentType: string;
    transform: Prisma.InputJsonValue;
  }): Promise<{ id: string; ref: string }> {
    const source = await assertDerivableSource(input.orgId, input.sourceAssetId);
    const { bytes } = input;
    const contentHash = sha256Hex(bytes);
    const existing = await mediaAssetRepository.findReadyByHash(input.orgId, contentHash);
    if (existing) return { id: existing.id, ref: existing.ref };

    const meta = await sharp(bytes).metadata();
    if (!meta.width || !meta.height) throw new DomainError("Could not read the image's dimensions");
    const pathname = `${source.objectKey.replace(/\.[^./]+$/, "")}-${input.fileSuffix}`;
    const ref = await putObject(pathname, bytes, input.contentType);
    return await mediaAssetRepository.createReady({
      orgId: input.orgId,
      uploaderId: input.uploaderId,
      ref,
      objectKey: pathname,
      mimeType: input.contentType,
      bytes: bytes.byteLength,
      width: meta.width,
      height: meta.height,
      contentHash,
      source: MediaAssetSource.DERIVED,
      derivedFromId: source.id,
      // An AI picture's derivatives stay AI pictures (ADR-0077).
      transform: inheritAiMark(source.transform, input.transform),
    });
  },

};
