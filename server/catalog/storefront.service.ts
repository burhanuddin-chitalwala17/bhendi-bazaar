/**
 * What an org may change about its own shop (org-storefront/storefront-branding).
 *
 * Two operations that look alike and are not: composing a storefront is an ordinary
 * edit, while changing a handle moves a public address and is its own authorised act
 * with its own consequences (ADR-0030 decision 4). Keeping them apart here is what
 * stops a handle riding along in an update payload.
 */

import { toInternalPath } from "@server/shared/internal-href";
import { orgRepository } from "@server/catalog/org.repository";
import { orgProfileRepository } from "@server/catalog/org-profile.repository";
import {
  orgBannerRepository,
  type OrgBannerInput,
} from "@server/catalog/org-banner.repository";
import { productsRepository } from "@server/catalog/product.read.repository";
import { productLookupRepository } from "@server/catalog/product-lookup.repository";
import { brandService } from "@server/catalog/brand.service";
import { reviewService } from "@server/catalog/review.service";
import { orderService } from "@server/checkout/order.service";
import {
  BUYERS_SAY_COUNT,
  PROOF_FLOORS,
  buyersSayFrom,
  proofFrom,
} from "@server/catalog/brand-page-proof";
import type { OrgRating } from "@server/catalog/review-rating";
import {
  toBrandPageDto,
  type BrandPageDto,
  type StorefrontPageDto,
  type StorefrontSettingsDto,
} from "@server/catalog/storefront.types";
import {
  LANDING_SHELF_LIMIT,
  SECTION,
  readHiddenSections,
  readFontKey,
  readStorefrontLook,
  type HideableSection,
  type PreviewLook,
} from "@server/catalog/storefront-themes";
import { CLAIM_LABEL, claimsFor, readClaims, type ClaimKey } from "@server/catalog/storefront-claims";
import { readOpeningHours, type OpeningHours } from "@server/catalog/storefront-hours";
import { orgStorefrontSlotRepository, StorefrontSlotKind } from "@server/catalog/org-storefront-slot.repository";
import { resolveImageSlot, type CurrentImage, type ImageSlotWriteInput } from "@server/catalog/image-slot-write";
import { IMAGE_SLOT } from "@server/catalog/image-slots";
import { readImageFraming, toImageSlotValue, toResponsiveImage, type ImageSlotRow, type ImageSlotValue } from "@server/catalog/image-framing";

import { categoryRepository } from "@server/catalog/category.read.repository";
import { mediaAssetService } from "@server/catalog/media-asset.service";
import { prisma } from "@server/shared/prisma";
import { NOT_A_PHOTO, changedBy } from "@server/catalog/storefront-copy";
import { Prisma } from "@prisma/client";
import type { HideableBrandPageSection } from "@server/catalog/brand-page-sections";
import {
  handleCandidates,
  holdCutoff,
  holdExpiresAt,
  isReservedHandle,
} from "@server/catalog/org.handle";
import { isUniqueViolation } from "@server/shared/slug";
import {
  ConflictError,
  DomainError,
  NotFoundError,
} from "@server/shared/domain-error";
import { isValidSlug } from "@server/shared/slug";

/**
 * A storefront slot as both the editor and the buyer's page read it (image-slots D10). A phone-only set
 * keeps `assetId` on the phone picture, so legacy readers of `assetId` still draw it; its framing's empty
 * desktop side says so, and then there is no desktop picture. One builder, so the editor's preview and
 * the buyer's page cannot disagree about it.
 */
const slotImageRow = (slot: { asset: { ref: string } | null; phoneAsset: { ref: string } | null; imageFraming: unknown }): ImageSlotRow => {
  const phoneOnly = slot.imageFraming != null && readImageFraming(slot.imageFraming).desktop === null;
  return {
    imageUrl: phoneOnly ? null : (slot.asset?.ref ?? null),
    phoneImageUrl: slot.phoneAsset?.ref ?? null,
    imageFraming: slot.imageFraming,
  };
};

/**
 * Looks only since org-profile U2 (D3): the facts are Shop details', so two editors never share a
 * column. The themed page's content joins them (storefront-themes D13); the accent is retired.
 */
export interface StorefrontSettingsInput {
  expectedUpdatedAt: string;
  heroUrl?: string | null;
  hiddenSections?: HideableBrandPageSection[] | null;
  heroLine?: string | null;
  heroPhotos?: string[] | null;
  /** Each hero photo as a desktop and phone set with its framing (image-slots D10); supersedes `heroPhotos`. */
  heroImages?: ImageSlotWriteInput[] | null;
  /** `image`, when sent, supersedes `photoUrl` for that collection (D10). */
  collections?: Array<{ categoryId: string; photoUrl?: string | null; image?: ImageSlotWriteInput | null }> | null;
  claims?: Array<{ key: ClaimKey; detail?: string | null }> | null;
  openingHours?: OpeningHours | null;
  storefrontHiddenSections?: HideableSection[] | null;
}


export interface BannerInput {
  title?: string | null;
  description?: string | null;
  /** Both pictures and their framing, resolved against this org's library (image-slots D7). */
  image?: ImageSlotWriteInput | null;
  imageAlt?: string | null;
  href?: string | null;
  isActive?: boolean;
}

/** Empty strings from a form mean "cleared", not "set to nothing". */
const orNull = (value: string | null | undefined) => value?.trim() || null;

/** A slot's pictures as the editor's field holds them. A slot saved before D10 has no framing: its one picture is the desktop one. */
function slotImageValue(slot: { asset: { ref: string } | null; phoneAsset: { ref: string } | null; imageFraming: unknown }): ImageSlotValue | null {
  return toImageSlotValue(slotImageRow(slot));
}

/**
 * A JSON column has two kinds of nothing. `null` tells Prisma to leave the column as it is,
 * which is what an update means everywhere else in the client, so clearing one needs
 * `JsonNull` — otherwise a shop that removes its last handle keeps showing the old ones.
 */
const jsonOrNull = (value: unknown) =>
  value === null || value === undefined
    ? Prisma.JsonNull
    : (value as Prisma.InputJsonValue);

/** Whitelisted field by field — the payload is never spread into a write. A shop's pictures come only
 *  from its own library (spec R7). */
async function normaliseBanner(orgId: string, input: BannerInput, current: CurrentImage | null): Promise<OrgBannerInput> {
  const image = await resolveImageSlot(IMAGE_SLOT.ORG_BANNER, orgId, input.image ?? null, current);
  return {
    ...image,
    title: orNull(input.title),
    description: orNull(input.description),
    imageAlt: orNull(input.imageAlt),
    href: orNull(input.href),
    isActive: input.isActive ?? true,
  };
}

/** How many numbered variants a taken link is checked against for a suggestion. */
const LINK_SUGGESTIONS = 5;

/** ux Refused: "That link is taken. Try {suggestion}." — the suggestion only when one is free. */
async function linkTaken(handle: string): Promise<ConflictError> {
  const candidates: string[] = [];
  const each = handleCandidates(handle);
  each.next(); // the taken one itself
  while (candidates.length < LINK_SUGGESTIONS) candidates.push(each.next().value as string);
  const free = await orgRepository.firstFreeHandle(candidates, holdCutoff());
  return new ConflictError(free ? `That link is taken. Try ${free}.` : "That link is taken.", { field: "handle" });
}

/** Q34: units sold in paid orders over this many days. */
export const BEST_SELLING_DAYS = 90;

type PublicProfile = NonNullable<Awaited<ReturnType<typeof orgProfileRepository.findPublicByHandle>>>;

async function brandPageOf(profile: PublicProfile): Promise<BrandPageDto> {
  const orgId = profile.org.id;
  const [brands, rating, recent, paidOrders] = await Promise.all([
    brandService.list(orgId),
    reviewService.ratingForOrg(orgId),
    reviewService.recentForOrg(orgId, BUYERS_SAY_COUNT),
    orderService.paidOrderCountForOrg(orgId),
  ]);
  return toBrandPageDto(profile, brands, {
    proof: proofFrom({
      ratingAverage: rating.average,
      ratingCount: rating.count,
      paidOrders,
    }),
    buyersSay: buyersSayFrom(recent, rating.count),
  });
}

export const storefrontService = {
  /**
   * The brand page of the shop at this handle, or null (brand-page D1).
   *
   * Built from the profile's public read and the brand aggregate's names, in this domain,
   * plus the proof other surfaces derive (D2): the reviews service's org aggregate and newest
   * published reviews, and checkout's paid-order count — each asked of a service, never a
   * repository (ADR-0033), and each cut off at its floor here (D3). The goods and category
   * tiles are not here: a product as a buyer sees it is priced in
   * `src/data-access-layer/products.dal.ts` (ADR-0018), and pricing it twice is what spec
   * R6 forbids, so the data-access layer adds those two slices beside this one.
   */
  async brandPage(handle: string): Promise<BrandPageDto | null> {
    const profile = await orgProfileRepository.findPublicByHandle(handle);
    return profile ? await brandPageOf(profile) : null;
  },

  /**
   * A themed shop's landing page (storefront-themes D9), or null when the shop has published no
   * look: an unthemed shop keeps today's pages (Q19). The brand page's face and proof, plus best
   * selling by units in paid orders over 90 days (Q34) and the derived dispatch time, both asked
   * of checkout. Ids only: the DAL prices the goods (ADR-0018). `preview` draws any shop in the
   * look its owner is trying (D12), published or not.
   */
  async storefrontPage(handle: string, preview?: PreviewLook): Promise<StorefrontPageDto | null> {
    const profile = await orgProfileRepository.findPublicByHandle(handle);
    // A preview draws the look the owner is trying, not the published one (D12).
    const look = profile ? (preview ?? readStorefrontLook(profile.themeKey, profile.paletteKey)) : null;
    if (!profile || !look) return null;
    const orgId = profile.org.id;
    const [brand, bestSellingIds, dispatchDays, slots, productType] = await Promise.all([
      brandPageOf(profile),
      orderService.bestSellingProductIdsForOrg(orgId, BEST_SELLING_DAYS, LANDING_SHELF_LIMIT),
      orderService.dispatchDaysForOrg(orgId),
      orgStorefrontSlotRepository.listForOrg(orgId),
      productLookupRepository.mainProductTypeForOrg(orgId),
    ]);
    // Hiding is subtraction at the source (brand-page R7): a hidden section's content never travels.
    const hidden = readHiddenSections(profile.storefrontHiddenSections);
    const shown = (section: HideableSection) => !hidden.includes(section);
    return {
      ...brand,
      ...(!shown(SECTION.STORY) && { about: null, owner: null }),
      themeKey: look.theme,
      paletteKey: look.palette,
      // A preview draws the face the owner is trying; a buyer's page, the published one (storefront-font D7).
      fontKey: preview ? (preview.font ?? null) : readFontKey(profile.fontKey),
      bestSellingIds,
      dispatchDays,
      heroLine: profile.heroLine?.trim() || null,
      heroPhotos: slots.filter((s) => s.kind === StorefrontSlotKind.HERO && s.asset).map((s) => s.asset!.ref),
      heroImages: slots
        .filter((s) => s.kind === StorefrontSlotKind.HERO && s.asset)
        .flatMap((s) => toResponsiveImage(slotImageRow(s), brand.name) ?? []),
      collections: shown(SECTION.COLLECTIONS)
        ? slots
            .filter((s) => s.kind === StorefrontSlotKind.COLLECTION && s.category)
            .map((s) => ({
              slug: s.category!.slug,
              name: s.category!.name,
              photoUrl: s.asset?.ref ?? (s.category!.heroImage || null),
              image: s.asset ? toResponsiveImage(slotImageRow(s), s.category!.name) : null,
            }))
        : [],
      claims: readClaims(profile.claims, productType).map((c) => ({ label: CLAIM_LABEL[c.key], detail: c.detail })),
      openingHours: shown(SECTION.VISIT) ? readOpeningHours(profile.openingHours) : null,
      themedHiddenSections: hidden,
    };
  },

  /**
   * The brand page's section facts for the shop's own status line, given the rating its caller
   * already read: no proof strip and no goods, which decide no section's standing.
   */
  async brandPageSectionFacts(handle: string, rating: OrgRating): Promise<BrandPageDto | null> {
    const profile = await orgProfileRepository.findPublicByHandle(handle);
    if (!profile) return null;
    const orgId = profile.org.id;
    const [brands, recent] = await Promise.all([
      brandService.list(orgId),
      rating.count >= PROOF_FLOORS.minReviewsForRating
        ? reviewService.recentForOrg(orgId, BUYERS_SAY_COUNT)
        : Promise.resolve([]),
    ]);
    return toBrandPageDto(profile, brands, { proof: null, buyersSay: buyersSayFrom(recent, rating.count) });
  },

  /**
   * This org's storefront as it stands, for its own editor: the version it read (D13), the themed
   * page's content parsed, and what its sheets offer — the shop's claim list and its categories.
   */
  async getSettings(orgId: string): Promise<StorefrontSettingsDto> {
    const [settings, slots, productType, categoryIds, categories] = await Promise.all([
      orgProfileRepository.findSettings(orgId),
      orgStorefrontSlotRepository.listForOrg(orgId),
      productLookupRepository.mainProductTypeForOrg(orgId),
      productsRepository.categoryIdsForOrg(orgId),
      categoryRepository.listIdentifiers(),
    ]);
    if (!settings) throw new NotFoundError("Organisation not found");
    const { updatedAt, claims, openingHours, storefrontHiddenSections, ...rest } = settings;
    const sold = new Set(categoryIds);
    return {
      ...rest,
      updatedAt: updatedAt.toISOString(),
      claims: readClaims(claims, productType),
      openingHours: readOpeningHours(openingHours),
      storefrontHiddenSections: readHiddenSections(storefrontHiddenSections),
      heroPhotos: slots.filter((s) => s.kind === StorefrontSlotKind.HERO && s.asset).map((s) => s.asset!.ref),
      heroImages: slots.flatMap((s) => (s.kind === StorefrontSlotKind.HERO ? [slotImageValue(s)].filter((v) => v !== null) : [])),
      collections: slots
        .filter((s) => s.kind === StorefrontSlotKind.COLLECTION && s.category)
        .map((s) => ({ categoryId: s.category!.id, photoUrl: s.asset?.ref ?? null, image: slotImageValue(s) })),
      claimOptions: claimsFor(productType).map((key) => ({ key, label: CLAIM_LABEL[key] })),
      categoryOptions: categories
        .filter((c) => sold.has(c.id))
        .map(({ id, name }) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  },

  /**
   * Save the shop's looks and its themed page's content (D13). Whitelisted by name, and a field not
   * sent is left as it is, so this save can never clear a column Shop details owns (org-profile
   * D3, Q17). Conditional on the version the editor read: a miss is "Changed by {Name}". A claim
   * must be on the shop's own list (Q21), a collection a category it sells, a photo one of its own
   * ready pictures, so the page draws nothing the shop could not have picked.
   */
  async saveSettings(orgId: string, userId: string, input: StorefrontSettingsInput) {
    const [productType, categoryIds] = await Promise.all([
      input.claims?.length ? productLookupRepository.mainProductTypeForOrg(orgId) : Promise.resolve(null),
      input.collections?.length ? productsRepository.categoryIdsForOrg(orgId) : Promise.resolve([]),
    ]);
    if (input.claims?.length) {
      const allowed = new Set<string>(claimsFor(productType));
      if (input.claims.some((claim) => !allowed.has(claim.key))) {
        throw new DomainError("That claim isn't on your shop's list.", { status: 400, field: "claims" });
      }
    }
    if (input.collections?.length) {
      const sold = new Set(categoryIds);
      if (input.collections.some((c) => !sold.has(c.categoryId))) {
        throw new DomainError("Pick a category your shop sells in.", { status: 400, field: "collections" });
      }
    }
    const assetOf = async (url: string | null | undefined, field: string) => {
      if (!url) return null;
      const asset = await mediaAssetService.findReadyImage(orgId, { ref: url });
      if (!asset) throw new DomainError(NOT_A_PHOTO, { status: 400, field });
      return asset.id;
    };
    // A picture already on a slot keeps its place even if it predates the library's sizes (image-slots R8).
    const existing = input.heroImages != null || input.collections?.some((c) => c.image !== undefined)
      ? await orgStorefrontSlotRepository.listForOrg(orgId)
      : [];
    const currentOf = (url: string | undefined): CurrentImage | null => {
      const slot = url ? existing.find((s) => s.asset?.ref === url) : undefined;
      return slot ? { imageUrl: url!, imageAssetId: slot.assetId } : null;
    };
    // One set, resolved against this shop's library: the same write path as its banners (D7).
    const imageSlot = async (slot: typeof IMAGE_SLOT.STOREFRONT_HERO | typeof IMAGE_SLOT.STOREFRONT_COLLECTION, image: ImageSlotWriteInput | null, field: string) => {
      const columns = await resolveImageSlot(slot, orgId, image, currentOf(image?.desktop?.url), field);
      return {
        assetId: columns.imageAssetId ?? columns.phoneImageAssetId,
        phoneAssetId: columns.phoneImageAssetId,
        imageFraming: columns.imageAssetId || columns.phoneImageAssetId ? columns.imageFraming : Prisma.JsonNull,
      };
    };
    const hero =
      input.heroImages != null
        ? (
            await Promise.all(
              input.heroImages.map(async (image) => ({ categoryId: null, ...(await imageSlot(IMAGE_SLOT.STOREFRONT_HERO, image, "heroImages")) })),
            )
          ).filter((slot) => slot.assetId !== null)
        : input.heroPhotos == null
          ? input.heroPhotos
          : await Promise.all(input.heroPhotos.map(async (url) => ({ categoryId: null, assetId: await assetOf(url, "heroPhotos") })));
    const collections =
      input.collections == null
        ? input.collections
        : await Promise.all(
            input.collections.map(async (c) =>
              c.image !== undefined
                ? { categoryId: c.categoryId, ...(await imageSlot(IMAGE_SLOT.STOREFRONT_COLLECTION, c.image, "collections")) }
                : { categoryId: c.categoryId, assetId: await assetOf(c.photoUrl, "collections") },
            ),
          );

    const now = new Date();
    const saved = await prisma.$transaction(async (tx) => {
      const written = await orgProfileRepository.updateLooksIfUnchanged(
        orgId,
        new Date(input.expectedUpdatedAt),
        {
          contentEditedByUserId: userId,
          contentEditedAt: now,
          updatedAt: now,
          ...(input.heroUrl !== undefined && { heroUrl: orNull(input.heroUrl) }),
          // JSON is cleared with `JsonNull`; `null` is Prisma's "leave this alone".
          ...(input.hiddenSections !== undefined && {
            hiddenSections: jsonOrNull(input.hiddenSections?.length ? input.hiddenSections : null),
          }),
          ...(input.heroLine !== undefined && { heroLine: orNull(input.heroLine) }),
          ...(input.claims !== undefined && {
            claims: jsonOrNull(
              input.claims?.length ? input.claims.map((c) => ({ key: c.key, detail: orNull(c.detail) })) : null,
            ),
          }),
          ...(input.openingHours !== undefined && { openingHours: jsonOrNull(input.openingHours) }),
          ...(input.storefrontHiddenSections !== undefined && {
            storefrontHiddenSections: jsonOrNull(
              input.storefrontHiddenSections?.length ? [...new Set(input.storefrontHiddenSections)] : null,
            ),
          }),
        },
        tx,
      );
      if (!written) return false;
      if (hero !== undefined) await orgStorefrontSlotRepository.replaceKind(orgId, StorefrontSlotKind.HERO, hero ?? [], tx);
      if (collections !== undefined) {
        await orgStorefrontSlotRepository.replaceKind(orgId, StorefrontSlotKind.COLLECTION, collections ?? [], tx);
      }
      return true;
    });
    if (!saved) {
      const current = await orgProfileRepository.findContentEditor(orgId);
      if (!current) throw new NotFoundError("Organisation not found");
      // The version is shared with Shop details and look publish; only a content save names its editor.
      const lastSaveWasContent = current.contentEditedAt?.getTime() === current.updatedAt.getTime();
      throw new ConflictError(changedBy(lastSaveWasContent ? (current.contentEditedBy?.name ?? null) : null));
    }
    return await this.getSettings(orgId);
  },

  /**
   * What an owner is told before they confirm a handle change (org-handle R4g).
   *
   * Returned rather than composed in the UI so the date the old address dies is
   * computed from the same window the server enforces — a warning that disagrees with
   * the behaviour is worse than none.
   */
  previewChange(currentHandle: string) {
    const from = new Date();
    return {
      current: currentHandle,
      oldAddressWorksUntil: holdExpiresAt(from).toISOString(),
    };
  },

  /**
   * Move this org to a new handle.
   *
   * Refuses before writing where a refusal is a fact about the world rather than a
   * race: a malformed handle, a reserved word, the handle it already has, or one
   * another org is still holding. Genuine contention — two orgs claiming the same free
   * handle at once — is left to the unique constraint and retried, because a prior
   * "is it free?" is stale the instant it is answered.
   */
  async changeHandle(orgId: string, requested: string) {
    const settings = await orgProfileRepository.findSettings(orgId);
    if (!settings) throw new NotFoundError("Organisation not found");

    const next = requested.trim().toLowerCase();
    if (!isValidSlug(next)) {
      throw new DomainError(
        "A handle can use lowercase letters, numbers and hyphens only.",
        { status: 400, field: "handle" },
      );
    }
    if (isReservedHandle(next)) {
      throw new ConflictError("That address is reserved by the platform.", {
        field: "handle",
      });
    }
    if (next === settings.handle) {
      throw new ConflictError("That is already this shop's address.", {
        field: "handle",
      });
    }
    if (await orgRepository.isHandleHeldByAnother(next, orgId, holdCutoff())) {
      // Held, not free: another shop left it recently and can still take it back.
      throw await linkTaken(next);
    }

    try {
      return await orgRepository.changeHandle(orgId, settings.handle, next);
    } catch (error) {
      if (isUniqueViolation(error, "handle")) throw await linkTaken(next);
      throw error;
    }
  },

  /** This org's banners, live and taken down, for its own editor. */
  async listBanners(orgId: string) {
    const rows = await orgBannerRepository.listForOrg(orgId);
    return rows.map((row) => ({
      id: row.id,
      orgId: row.orgId,
      title: row.title,
      description: row.description,
      imageUrl: row.imageUrl,
      image: toImageSlotValue(row),
      imageAlt: row.imageAlt,
      href: row.href,
      isActive: row.isActive,
    }));
  },

  async addBanner(orgId: string, input: BannerInput) {
    const href = await this.resolveOwnHref(orgId, input.href);
    return await orgBannerRepository.create(orgId, await normaliseBanner(orgId, { ...input, href }, null));
  },

  async editBanner(orgId: string, id: string, input: BannerInput) {
    const href = await this.resolveOwnHref(orgId, input.href);
    const current = await orgBannerRepository.findForOrg(orgId, id);
    if (!current) throw new NotFoundError("Banner not found");
    const updated = await orgBannerRepository.update(orgId, id, await normaliseBanner(orgId, { ...input, href }, current));
    if (!updated) throw new NotFoundError("Banner not found");
  },

  async removeBanner(orgId: string, id: string) {
    const removed = await orgBannerRepository.remove(orgId, id);
    if (!removed) throw new NotFoundError("Banner not found");
  },

  async reorderBanners(orgId: string, ids: string[]) {
    await orgBannerRepository.reorder(orgId, ids);
  },

  /**
   * Reduce a destination to a path this shop owns, or refuse it
   * (storefront-branding R2c).
   *
   * An org pastes what is in its address bar, so `href` usually arrives absolute. The
   * stored value is always the **path**: an absolute one carries the origin it was
   * copied from, and `http://localhost:3000/store/…` is a link that works on one
   * machine and nowhere else. Normalising here rather than at the call site means the
   * column cannot hold both shapes.
   *
   * The regex proves the shape; this proves the ownership — that the handle is this
   * org's, and that a product slug names something it actually sells. Without the
   * second half a shop could point its promotion at a competitor's goods.
   */
  async resolveOwnHref(
    orgId: string,
    href: string | null | undefined,
  ): Promise<string | null> {
    const raw = href?.trim();
    if (!raw) return null;

    const settings = await orgProfileRepository.findSettings(orgId);
    if (!settings) throw new NotFoundError("Organisation not found");

    const refuse = () => {
      throw new ConflictError(
        "A promotion can only point at your own shop or one of your own products.",
        // Fixable by editing the box, so it belongs on the box (ADR-0013).
        { field: "href" },
      );
    };

    // One rule for what counts as our own site, shared with the platform's banners
    // (`internal-href.ts`): a full URL pasted from the address bar is reduced to its
    // path, and anything pointing elsewhere is refused rather than quietly rewritten.
    const target = toInternalPath(raw);
    if (!target) refuse();

    const path = target!.split("?")[0];
    const ownShop =
      path === `/store/${settings.handle}` ||
      path.startsWith(`/store/${settings.handle}/`);

    if (!ownShop) {
      const slug = path.startsWith("/product/")
        ? path.slice("/product/".length)
        : null;
      const product = slug
        ? await productsRepository.getProductBySlug(slug)
        : null;
      if (!product || product.orgId !== orgId) refuse();
    }

    return target;
  },

  /** A handle this name would produce, for the editor's suggestion. */
  suggestHandle(name: string) {
    return handleCandidates(name).next().value as string;
  },
};
