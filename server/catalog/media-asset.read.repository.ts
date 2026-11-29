import { prisma } from "@server/shared/prisma";
import { MediaAssetKind, MediaAssetState, Prisma } from "@prisma/client";
import type { MediaLibraryFilters } from "@/lib/validation/schemas/media-library.schema";
import { MEDIA_LIBRARY_PAGE_SIZE, type MediaAssetRow, type MediaUseDto } from "@server/catalog/media-library.types";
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

export const UNUSED: Prisma.MediaAssetWhereInput = Object.fromEntries(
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

/** The library's read projections of `MediaAsset`; every write stays on `mediaAssetRepository` (ADR-0003). */
export class MediaAssetReadRepository {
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

  /** One asset from any library, for the platform owner's read-only view. */
  async findAnywhere(id: string): Promise<MediaAssetRow | null> {
    return await prisma.mediaAsset.findUnique({ where: { id }, select: LIBRARY_SELECT });
  }
}

export const mediaAssetReadRepository = new MediaAssetReadRepository();
