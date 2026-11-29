import { prisma } from "@server/shared/prisma";
import {
  MediaAssetKind,
  MediaAssetSource,
  MediaAssetState,
  MediaRetiredBy,
  Prisma,
} from "@prisma/client";
import type { MediaLibraryFilters } from "@/lib/validation/schemas/media-library.schema";
import { MEDIA_LIBRARY_PAGE_SIZE, type MediaAssetRow, type MediaTag, type MediaUseDto } from "@server/catalog/media-library.types";
import { VIDEO_TRANSFORM } from "@server/catalog/video";

/**
 * Where an asset is *shown*: a gallery row, a category's hero, a shop's mark or cover, a banner,
 * or as a video's poster (spec R8). These are its uses, and a use is what retirement is refused
 * over — the picture would vanish from a page somebody is looking at.
 */
const USE_RELATIONS = [
  "productMedia",
  "categoryHeroes",
  "profileLogos",
  "profileHeroes",
  "storefrontSlots",
  "orgBanners",
  "banners",
  "orgBannerPhones",
  "storefrontSlotPhones",
  "bannerPhones",
  "postersFor",
] as const;

/**
 * A derivative is not a use. A crop, a rendition, an enhanced copy is its own file shown on its
 * own; nothing breaks on a screen when its source leaves the library. What it does mean is that
 * the source's *bytes* must stay — a rendition falls back to them for pixels the crop discarded
 * and a reframe starts from them again (trd D6a). So a source with children may be retired, and
 * the sweep leaves its object alone until the children are gone.
 */
const LINEAGE_RELATIONS = ["derivatives"] as const;

const REFERENCE_COUNTS = Object.fromEntries(
  [...USE_RELATIONS, ...LINEAGE_RELATIONS].map((relation) => [relation, true]),
) as Record<(typeof USE_RELATIONS)[number] | (typeof LINEAGE_RELATIONS)[number], true>;

const UNUSED: Prisma.MediaAssetWhereInput = Object.fromEntries(
  USE_RELATIONS.map((relation) => [relation, { none: {} }]),
);
const USED: Prisma.MediaAssetWhereInput = {
  OR: USE_RELATIONS.map((relation) => ({ [relation]: { some: {} } })),
};

const LIBRARY_SELECT = {
  id: true,
  kind: true,
  ref: true,
  width: true,
  height: true,
  bytes: true,
  mimeType: true,
  source: true,
  state: true,
  durationMs: true,
  failureReason: true,
  createdAt: true,
  orgId: true,
  retiredAt: true,
  retiredBy: true,
  retiredReason: true,
  tags: true,
  // A hosted video's poster frame and renditions, so its tile has a picture and its sheet can play
  // it (video-hosting D5, D7). A crop's transform has no `kind`, so a photograph's derivatives never match.
  derivatives: {
    where: {
      state: MediaAssetState.READY,
      OR: [
        { transform: { path: ["kind"], equals: VIDEO_TRANSFORM.POSTER } },
        { transform: { path: ["kind"], equals: VIDEO_TRANSFORM.RENDITION } },
      ],
    },
    select: { ref: true, width: true, height: true, transform: true },
  },
  // The photograph chosen over the frame (spec R8); its ref is what the tile shows when set.
  posterAsset: { select: { ref: true } },
  _count: { select: REFERENCE_COUNTS },
} satisfies Prisma.MediaAssetSelect;

/** What the library shows: ready assets, and a video on its way there or fallen short (spec R7). A pending upload is nobody's yet. */
const LIBRARY_STATES = [MediaAssetState.READY, MediaAssetState.PROCESSING, MediaAssetState.FAILED];

/**
 * The library's filters as a Prisma `where` (spec R6).
 *
 * `scope` is one org, or `null` for the platform's own collection — category heroes and home
 * banners, which belong to nobody — or `undefined` for every library at once, which is what the
 * platform owner's read-only view asks for (trd D10). The three are one query on purpose: an
 * admin listing that drifted from the org's own is how the two come to disagree about what a
 * library contains.
 */
function libraryWhere(
  scope: string | null | undefined,
  filters: MediaLibraryFilters,
): Prisma.MediaAssetWhereInput {
  const inProduct: Prisma.ProductMediaWhereInput | null =
    filters.productId || filters.slot
      ? { ...(filters.productId ? { productId: filters.productId } : {}), ...(filters.slot ? { slot: filters.slot } : {}) }
      : null;
  return {
    ...(scope === undefined ? {} : { orgId: scope }),
    // A video's renditions and its poster frame are its machinery, not pictures an org member
    // would ever choose: one upload became three tiles until this. Anything derived from a
    // photograph — a crop, an improvement — is a picture they made, and stays.
    NOT: { derivedFrom: { kind: MediaAssetKind.VIDEO } },
    state: filters.retired ? MediaAssetState.RETIRED : { in: LIBRARY_STATES },
    ...(filters.kind ? { kind: filters.kind } : {}),
    ...(filters.source ? { source: filters.source } : {}),
    ...(filters.from || filters.to ? { createdAt: { gte: filters.from, lte: filters.to } } : {}),
    ...(inProduct ? { productMedia: { some: inProduct } } : {}),
    ...(filters.usage === "used" ? USED : filters.usage === "unused" ? UNUSED : {}),
    ...(filters.tag ? { tags: { has: filters.tag } } : {}),
  };
}

/** A Prisma client or the transaction client a caller is already inside. */
export type MediaDb = Pick<typeof prisma, "mediaAsset">;

export interface PendingAssetInput {
  orgId: string | null;
  uploaderId: string | null;
  ref: string;
  objectKey: string;
  mimeType: string;
  bytes: number;
  /** IMAGE unless the presign was for a video (video-hosting D1). */
  kind?: MediaAssetKind;
  contentHash?: string | null;
  /** UPLOAD unless these bytes were made from another asset, which the next two then name (trd D6a). */
  source?: MediaAssetSource;
  derivedFromId?: string | null;
  transform?: Prisma.InputJsonValue | null;
}

/** A ready record: what is known about bytes the store already holds, or a URL we do not host. */
export interface ReadyAssetInput {
  orgId: string | null;
  uploaderId: string | null;
  ref: string;
  objectKey: string | null;
  mimeType: string | null;
  bytes: number | null;
  width: number | null;
  height: number | null;
  contentHash?: string | null;
  /** IMAGE unless said otherwise: the worker records a video's renditions as VIDEO (video-hosting D3). */
  kind?: MediaAssetKind;
  durationMs?: number | null;
  /** UPLOAD unless these bytes were made from another asset, which the next two then name. */
  source?: MediaAssetSource;
  derivedFromId?: string | null;
  transform?: Prisma.InputJsonValue | null;
}

export interface ConfirmedDimensions {
  width: number;
  height: number;
  bytes: number;
  mimeType: string;
}

/** What the store holds for a video at confirm; its dimensions and duration wait for the worker. */
export interface StoredBytes {
  bytes: number;
  mimeType: string;
}

export interface ProbedVideo {
  width: number;
  height: number;
  durationMs: number;
}

/**
 * The one reader and writer of `MediaAsset` (ADR-0003, media-library trd D1). Rows are
 * created pending at presign and confirmed after the bytes land (D2); the backfill and the
 * server upload path create them ready. Nothing here deletes a ready asset — retirement is
 * a state (R7) — and only stale pending rows, which never had a confirmed object, go.
 */
export class MediaAssetRepository {
  async createPending(input: PendingAssetInput, db: MediaDb = prisma) {
    const { kind = MediaAssetKind.IMAGE, source = MediaAssetSource.UPLOAD, derivedFromId = null, transform = null, ...asset } = input;
    return await db.mediaAsset.create({
      data: {
        kind,
        source,
        state: MediaAssetState.PENDING,
        derivedFromId,
        // A JSON column takes Prisma's own null, not JavaScript's; leaving it out stores NULL.
        ...(transform === null ? {} : { transform }),
        ...asset,
      },
      select: { id: true, ref: true },
    });
  }

  /**
   * An image of this owner's that a crop may be made from (trd D6a). Ready, not merely present:
   * a pending source can still be swept, and a derivative pointing at it would block the sweep.
   * A null org is the platform's own collection.
   */
  async findReadySource(orgId: string | null, id: string, db: MediaDb = prisma) {
    return await db.mediaAsset.findFirst({
      where: { id, orgId, kind: MediaAssetKind.IMAGE, state: MediaAssetState.READY },
      select: { id: true, width: true, height: true, transform: true },
    });
  }

  /**
   * A ready photograph we host, for another domain to derive from (image-enhancement trd D1): by
   * id, or by the URL a gallery row carries, since the editor knows only the URL. Scoped to the org,
   * and only one with an object, because the caller wants its bytes.
   */
  async findReadyImage(
    orgId: string,
    source: { assetId?: string | null; ref?: string | null },
    db: MediaDb = prisma,
  ) {
    if (!source.assetId && !source.ref) return null;
    return await db.mediaAsset.findFirst({
      where: {
        orgId,
        kind: MediaAssetKind.IMAGE,
        state: MediaAssetState.READY,
        objectKey: { not: null },
        ...(source.assetId ? { id: source.assetId } : { ref: source.ref ?? undefined }),
      },
      select: { id: true, ref: true, width: true, height: true },
    });
  }

  /**
   * A ready picture in this owner's library by the URL a slot field carries (image-slots trd D7). A
   * null org is the platform's own: a shop's picture never resolves for a home banner, nor another
   * shop's for this one.
   */
  async findReadyImageByRef(orgId: string | null, ref: string, db: MediaDb = prisma) {
    return await db.mediaAsset.findFirst({
      where: { orgId, ref, kind: MediaAssetKind.IMAGE, state: MediaAssetState.READY },
      select: { id: true, ref: true, width: true, height: true },
    });
  }

  /** How many of these ids are ready assets in this org's library (post-composer D7). */
  async readyKinds(orgId: string, ids: string[], db: MediaDb = prisma) {
    return await db.mediaAsset.findMany({ where: { id: { in: ids }, orgId, state: MediaAssetState.READY }, select: { id: true, kind: true } });
  }

  /** Confirm only moves a PENDING row; a second confirm is a no-op reported as `false`. */
  async confirm(id: string, dims: ConfirmedDimensions, db: MediaDb = prisma) {
    const result = await db.mediaAsset.updateMany({
      where: { id, state: MediaAssetState.PENDING },
      data: { ...dims, state: MediaAssetState.READY },
    });
    return result.count === 1;
  }

  /**
   * A video's confirm (video-hosting D1, D2): the bytes are in the store, so the row leaves PENDING,
   * but it is not ready until the worker has made it playable. One conditional statement, so a
   * second confirm moves nothing and enqueues nothing.
   */
  async startProcessing(id: string, stored: StoredBytes, db: MediaDb = prisma) {
    const result = await db.mediaAsset.updateMany({
      where: { id, state: MediaAssetState.PENDING },
      data: { ...stored, state: MediaAssetState.PROCESSING },
    });
    return result.count === 1;
  }

  /** The worker is done: the source gains what ffprobe read and becomes READY (video-hosting D3). */
  async finishProcessing(id: string, probe: ProbedVideo, db: MediaDb = prisma) {
    const result = await db.mediaAsset.updateMany({
      where: { id, state: MediaAssetState.PROCESSING },
      data: { ...probe, state: MediaAssetState.READY },
    });
    return result.count === 1;
  }

  /**
   * The worker could not make it playable (spec R7). The reason is what the org member reads;
   * `dropObject` says the bytes are gone too, which is the case for a clip past a limit.
   */
  async failProcessing(id: string, failureReason: string, options: { dropObject: boolean }, db: MediaDb = prisma) {
    const result = await db.mediaAsset.updateMany({
      where: { id, state: MediaAssetState.PROCESSING },
      data: { state: MediaAssetState.FAILED, failureReason, ...(options.dropObject ? { objectKey: null } : {}) },
    });
    return result.count === 1;
  }

  /** What has already been made from a source, so a re-run of the worker adds nothing (ADR-0038 D4). */
  async findDerivatives(sourceId: string, db: MediaDb = prisma) {
    return await db.mediaAsset.findMany({
      where: { derivedFromId: sourceId, state: { not: MediaAssetState.RETIRED } },
      select: { id: true, kind: true, ref: true, transform: true },
    });
  }

  async createReady(input: ReadyAssetInput, db: MediaDb = prisma) {
    const {
      kind = MediaAssetKind.IMAGE,
      source = MediaAssetSource.UPLOAD,
      derivedFromId = null,
      transform = null,
      durationMs = null,
      ...asset
    } = input;
    return await db.mediaAsset.create({
      data: {
        kind,
        source,
        state: MediaAssetState.READY,
        derivedFromId,
        durationMs,
        ...(transform === null ? {} : { transform }),
        ...asset,
      },
      select: { id: true, ref: true },
    });
  }

  /** A video reference the library knows about: an id and its owner, no bytes (spec R5a). */
  async createEmbed(input: { orgId: string | null; ref: string }, db: MediaDb = prisma) {
    return await db.mediaAsset.create({
      data: {
        kind: MediaAssetKind.VIDEO_EMBED,
        source: MediaAssetSource.EMBED,
        state: MediaAssetState.READY,
        ref: input.ref,
        orgId: input.orgId,
        uploaderId: null,
        objectKey: null,
        mimeType: null,
        bytes: null,
      },
      select: { id: true, ref: true },
    });
  }

  async findById(id: string, db: MediaDb = prisma) {
    return await db.mediaAsset.findUnique({ where: { id } });
  }

  async findByRef(kind: MediaAssetKind, ref: string, db: MediaDb = prisma) {
    return await db.mediaAsset.findFirst({
      where: { kind, ref, state: { not: MediaAssetState.RETIRED } },
      select: { id: true, ref: true, state: true },
    });
  }

  /**
   * The ids behind a set of stored-file refs, for linking gallery rows on write (trd D1). Only
   * ready photographs link — a pending one has no confirmed object yet, and the backfill catches
   * up later — while a video links from confirm on, so a gallery saved during the transcode
   * still names its asset (video-hosting spec R3).
   */
  async idsByRefs(refs: string[], db: MediaDb = prisma): Promise<Map<string, string>> {
    if (refs.length === 0) return new Map();
    const rows = await db.mediaAsset.findMany({
      where: {
        ref: { in: refs },
        OR: [
          { kind: MediaAssetKind.IMAGE, state: MediaAssetState.READY },
          { kind: MediaAssetKind.VIDEO, state: { in: [MediaAssetState.READY, MediaAssetState.PROCESSING] } },
        ],
      },
      select: { id: true, ref: true },
    });
    return new Map(rows.map((row) => [row.ref, row.id]));
  }

  /**
   * The asset already holding these bytes for this org, if any (media-library D11). Scoped by
   * org on purpose: another org's identical file is not this org's asset. A video still being
   * transcoded counts — the same clip sent twice in a minute is one video (video-hosting D6) —
   * while a failed one does not, so a retry after a failure gets a fresh attempt.
   */
  async findReadyByHash(orgId: string | null, contentHash: string, db: MediaDb = prisma) {
    return await db.mediaAsset.findFirst({
      where: { orgId, contentHash, state: { in: [MediaAssetState.READY, MediaAssetState.PROCESSING] } },
      select: { id: true, ref: true, width: true, height: true },
      orderBy: { createdAt: "asc" },
    });
  }

  /** Ready images the backfill still has to hash — those recorded before the column existed. */
  async listWithoutHash(limit: number, db: MediaDb = prisma) {
    return await db.mediaAsset.findMany({
      where: { kind: MediaAssetKind.IMAGE, state: MediaAssetState.READY, contentHash: null },
      select: { id: true, ref: true },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
  }

  async setHash(id: string, contentHash: string, db: MediaDb = prisma) {
    await db.mediaAsset.update({ where: { id }, data: { contentHash } });
  }

  /** The org's own video references behind a set of ids (spec R5a). Libraries never share, so the org scopes it. */
  async embedIdsByRefs(orgId: string, refs: string[], db: MediaDb = prisma): Promise<Map<string, string>> {
    if (refs.length === 0) return new Map();
    const rows = await db.mediaAsset.findMany({
      where: { orgId, kind: MediaAssetKind.VIDEO_EMBED, ref: { in: refs }, state: MediaAssetState.READY },
      select: { id: true, ref: true },
    });
    return new Map(rows.map((row) => [row.ref, row.id]));
  }

  /** Pending rows older than the cutoff: candidates for the sweep, with what they were about to be. */
  async findStalePending(before: Date, db: MediaDb = prisma) {
    return await db.mediaAsset.findMany({
      where: { state: MediaAssetState.PENDING, createdAt: { lt: before } },
      select: { id: true, ref: true, objectKey: true },
    });
  }

  async deletePending(ids: string[], db: MediaDb = prisma) {
    if (ids.length === 0) return 0;
    const result = await db.mediaAsset.deleteMany({
      where: { id: { in: ids }, state: MediaAssetState.PENDING },
    });
    return result.count;
  }

  /** Which of these refs something still points at — the sweep's safety net (trd D2). */
  async referencedRefs(refs: string[]): Promise<Set<string>> {
    if (refs.length === 0) return new Set();
    const inRefs = { in: refs } satisfies Prisma.StringFilter;
    const [media, categories, profiles, orgBanners, banners] = await Promise.all([
      prisma.productMedia.findMany({ where: { ref: inRefs }, select: { ref: true } }),
      prisma.category.findMany({ where: { heroImage: inRefs }, select: { heroImage: true } }),
      prisma.orgProfile.findMany({
        where: { OR: [{ logoUrl: inRefs }, { heroUrl: inRefs }] },
        select: { logoUrl: true, heroUrl: true },
      }),
      prisma.orgBanner.findMany({
        where: { OR: [{ imageUrl: inRefs }, { phoneImageUrl: inRefs }] },
        select: { imageUrl: true, phoneImageUrl: true },
      }),
      prisma.banner.findMany({
        where: { OR: [{ imageUrl: inRefs }, { phoneImageUrl: inRefs }] },
        select: { imageUrl: true, phoneImageUrl: true },
      }),
    ]);
    const used = new Set<string>();
    media.forEach((r) => used.add(r.ref));
    categories.forEach((r) => used.add(r.heroImage));
    profiles.forEach((r) => {
      if (r.logoUrl) used.add(r.logoUrl);
      if (r.heroUrl) used.add(r.heroUrl);
    });
    for (const r of [...orgBanners, ...banners]) {
      if (r.imageUrl) used.add(r.imageUrl);
      if (r.phoneImageUrl) used.add(r.phoneImageUrl);
    }
    return used;
  }

  /** One page of an org's library with each asset's reference count, newest first (spec R6, trd D7). */
  async listForOrg(orgId: string, filters: MediaLibraryFilters): Promise<{ rows: MediaAssetRow[]; total: number }> {
    return await this.listIn(orgId, filters);
  }

  /**
   * The same page, across every library or one chosen from them (trd D10). Pass `undefined`
   * for all, an org id for one, `null` for the platform's own.
   */
  async listIn(
    scope: string | null | undefined,
    filters: MediaLibraryFilters,
  ): Promise<{ rows: MediaAssetRow[]; total: number }> {
    const where = libraryWhere(scope, filters);
    const [rows, total] = await Promise.all([
      prisma.mediaAsset.findMany({
        where,
        select: LIBRARY_SELECT,
        orderBy: { createdAt: "desc" },
        skip: (filters.page - 1) * MEDIA_LIBRARY_PAGE_SIZE,
        take: MEDIA_LIBRARY_PAGE_SIZE,
      }),
      prisma.mediaAsset.count({ where }),
    ]);
    return { rows, total };
  }

  async findForOrg(orgId: string, id: string): Promise<MediaAssetRow | null> {
    return await prisma.mediaAsset.findFirst({ where: { id, orgId }, select: LIBRARY_SELECT });
  }

  /** The org's confirmed rows among `ids`, enough to sort a bulk action's outcome (bulk-actions D3, D4). */
  async findManyForOrg(orgId: string, ids: string[]) {
    return await prisma.mediaAsset.findMany({
      where: { id: { in: ids }, orgId, state: { not: MediaAssetState.PENDING } },
      select: { id: true, kind: true, state: true, objectKey: true, bytes: true, mimeType: true },
    });
  }

  /** Where an asset is used, named for the org: a query over the referencing relations, never a counter (trd D7). */
  async usesOf(id: string): Promise<MediaUseDto[]> {
    const asset = await prisma.mediaAsset.findUnique({
      where: { id },
      select: {
        productMedia: { select: { slot: true, product: { select: { id: true, name: true } } } },
        categoryHeroes: { select: { id: true, name: true } },
        profileLogos: { select: { orgId: true } },
        profileHeroes: { select: { orgId: true } },
        storefrontSlots: { select: { orgId: true, kind: true, category: { select: { name: true } } } },
        orgBanners: { select: { id: true, title: true } },
        banners: { select: { id: true, title: true } },
        orgBannerPhones: { select: { id: true, title: true } },
        storefrontSlotPhones: { select: { orgId: true, category: { select: { name: true } } } },
        bannerPhones: { select: { id: true, title: true } },
        derivatives: { select: { id: true, source: true } },
        postersFor: { select: { id: true } },
      },
    });
    if (!asset) return [];
    return [
      ...asset.productMedia.map((row) => ({ kind: "product" as const, id: row.product.id, label: row.product.name, slot: row.slot })),
      ...asset.categoryHeroes.map((row) => ({ kind: "category" as const, id: row.id, label: row.name, slot: null })),
      ...asset.profileLogos.map((row) => ({ kind: "storefront-logo" as const, id: row.orgId, label: "Storefront logo", slot: null })),
      ...asset.profileHeroes.map((row) => ({ kind: "storefront-hero" as const, id: row.orgId, label: "Storefront hero", slot: null })),
      ...asset.storefrontSlots.map((row) =>
        row.category
          ? { kind: "storefront-collection" as const, id: row.orgId, label: row.category.name, slot: null }
          : { kind: "storefront-hero" as const, id: row.orgId, label: "Storefront hero", slot: null },
      ),
      ...asset.orgBanners.map((row) => ({ kind: "storefront-banner" as const, id: row.id, label: row.title ?? "Storefront banner", slot: null })),
      ...asset.banners.map((row) => ({ kind: "home-banner" as const, id: row.id, label: row.title ?? "Home banner", slot: null })),
      ...asset.orgBannerPhones.map((row) => ({ kind: "storefront-banner" as const, id: row.id, label: `${row.title ?? "Storefront banner"} (phone)`, slot: null })),
      ...asset.storefrontSlotPhones.map((row) =>
        row.category
          ? { kind: "storefront-collection" as const, id: row.orgId, label: `${row.category.name} (phone)`, slot: null }
          : { kind: "storefront-hero" as const, id: row.orgId, label: "Storefront hero (phone)", slot: null },
      ),
      ...asset.bannerPhones.map((row) => ({ kind: "home-banner" as const, id: row.id, label: `${row.title ?? "Home banner"} (phone)`, slot: null })),
      ...asset.postersFor.map((row) => ({ kind: "video-poster" as const, id: row.id, label: "Video poster", slot: null })),
    ];
  }

  /**
   * Add a tag to the org's images that lack it (media-tags D2, D3): one statement, idempotent, so a
   * gallery saved twice tags once. Only this org's images: a gallery naming a platform picture or
   * another shop's leaves that picture alone (R5). Nor a video, nor a retired one (bulk-actions D3).
   */
  async addTag(ids: string[], tag: MediaTag, orgId: string, db: MediaDb = prisma): Promise<void> {
    if (ids.length === 0) return;
    await db.mediaAsset.updateMany({
      where: { id: { in: ids }, orgId, kind: MediaAssetKind.IMAGE, state: { not: MediaAssetState.RETIRED }, NOT: { tags: { has: tag } } },
      data: { tags: { push: tag } },
    });
  }

  /**
   * The shop's own toggle (media-tags R6), on one of its photographs that is not retired. Adding is
   * one conditional statement; removing is a compare-and-set against the tags just read, so a
   * concurrent change is never overwritten. False means no such photograph for this org.
   */
  async setTag(orgId: string, id: string, tag: MediaTag, on: boolean): Promise<boolean> {
    const mine = { id, orgId, kind: MediaAssetKind.IMAGE, state: { not: MediaAssetState.RETIRED } };
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const row = await prisma.mediaAsset.findFirst({ where: mine, select: { tags: true } });
      if (!row) return false;
      if (row.tags.includes(tag) === on) return true;
      const next = on ? [...row.tags, tag] : row.tags.filter((held) => held !== tag);
      const { count } = await prisma.mediaAsset.updateMany({
        where: { ...mine, tags: { equals: row.tags } },
        data: { tags: { set: next } },
      });
      if (count === 1) return true;
    }
    throw new Error(`Tags on ${id} kept changing; try again`);
  }

  /**
   * The photograph that stands in for a video, or null to go back to the worker's frame (spec R8),
   * in one conditional statement: the row moves only if it is this org's hosted video. Whether the
   * photograph may be chosen — this org's, ready, a photograph — is the service's check before this.
   */
  async setPoster(orgId: string, videoId: string, posterAssetId: string | null): Promise<boolean> {
    const result = await prisma.mediaAsset.updateMany({
      where: { id: videoId, orgId, kind: MediaAssetKind.VIDEO, state: { not: MediaAssetState.RETIRED } },
      data: { posterAssetId },
    });
    return result.count === 1;
  }

  /**
   * Retire in one conditional statement (spec R7): the row moves only if it is this org's, ready,
   * and nothing points at it. A read-then-write would let a reference land between the two.
   */
  async retireUnused(orgId: string, id: string, now: Date = new Date()): Promise<boolean> {
    const result = await prisma.mediaAsset.updateMany({
      // A failed video is retired the same way (spec R7): it is in the library, and this is how it leaves.
      where: { id, orgId, state: { in: [MediaAssetState.READY, MediaAssetState.FAILED] }, ...UNUSED },
      data: { state: MediaAssetState.RETIRED, retiredAt: now, retiredBy: MediaRetiredBy.ORG },
    });
    return result.count === 1;
  }

  /**
   * The platform taking an image down over a breach (spec R12, trd D10).
   *
   * Conditional like every other retirement, so two admins acting at once produce one
   * retirement and one honest `false` — and deliberately not scoped to an org, because the
   * whole point is that the platform reaches any library. Unlike an org's own retirement this
   * does not wait for the image to be unused: a breach has to come down while it is on a page,
   * and the sweep will find it once the pages stop pointing at it.
   */
  async retireByPlatform(
    id: string,
    reason: string,
    now: Date = new Date(),
  ): Promise<boolean> {
    const result = await prisma.mediaAsset.updateMany({
      where: { id, state: { in: [MediaAssetState.READY, MediaAssetState.PROCESSING, MediaAssetState.FAILED] } },
      data: {
        state: MediaAssetState.RETIRED,
        retiredAt: now,
        retiredBy: MediaRetiredBy.PLATFORM,
        retiredReason: reason,
      },
    });
    return result.count === 1;
  }

  /**
   * The rendition of a source for one surface, or null (renditions D2, R2).
   *
   * The pair is what identifies it, so the second request for a surface finds the first
   * result instead of rendering the same pixels again. A retired one does not count: it is on
   * its way out, and handing it back would resurrect an image the sweep is about to delete.
   */
  async findRendition(sourceAssetId: string, surface: string) {
    return await prisma.mediaAsset.findFirst({
      where: {
        derivedFromId: sourceAssetId,
        state: MediaAssetState.READY,
        transform: { path: ["surface"], equals: surface },
      },
      select: { id: true, ref: true, width: true, height: true },
    });
  }

  /**
   * Retire every rendition of a source, in one statement (renditions D5).
   *
   * A cascade by query rather than a database trigger: the rule is then readable in the code
   * that owns it, and the sweep collects their objects on the same schedule as any other
   * retired asset. Only renditions — a crop and an improvement are pictures the shop made and
   * outlive the source they came from.
   */
  async retireRenditionsOf(sourceAssetId: string, now: Date = new Date()): Promise<number> {
    const result = await prisma.mediaAsset.updateMany({
      where: {
        derivedFromId: sourceAssetId,
        state: { in: [MediaAssetState.READY, MediaAssetState.FAILED] },
        transform: { path: ["surface"], not: Prisma.DbNull },
      },
      data: { state: MediaAssetState.RETIRED, retiredAt: now, retiredBy: MediaRetiredBy.ORG },
    });
    return result.count;
  }

  /** One asset from any library, for the platform owner's read-only view. */
  async findAnywhere(id: string): Promise<MediaAssetRow | null> {
    return await prisma.mediaAsset.findUnique({ where: { id }, select: LIBRARY_SELECT });
  }

  /** Retired before the cutoff and still holding an object: candidates for deletion (R7's grace period). */
  async findStaleRetired(before: Date) {
    return await prisma.mediaAsset.findMany({
      // A source with children keeps its bytes: they are what a rendition falls back to and what a
      // reframe starts from, and the children outlive the source's place in the library (D6a).
      where: {
        state: MediaAssetState.RETIRED,
        retiredAt: { lt: before },
        objectKey: { not: null },
        derivatives: { none: {} },
      },
      select: { id: true, ref: true, objectKey: true },
    });
  }

  /** The object is gone; the record stays, saying so (ADR-0032). */
  async clearObject(id: string): Promise<void> {
    await prisma.mediaAsset.update({ where: { id }, data: { objectKey: null } });
  }
}

export const mediaAssetRepository = new MediaAssetRepository();
