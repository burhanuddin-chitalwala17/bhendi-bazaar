import type { Prisma } from "@prisma/client";

/**
 * Where an asset is *shown*: a gallery row, a category's hero, a shop's mark or cover, a banner,
 * or as a video's poster (spec R8). These are its uses, and a use is what retirement is refused
 * over — the picture would vanish from a page somebody is looking at.
 */
export const USE_RELATIONS = [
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

export const UNUSED: Prisma.MediaAssetWhereInput = Object.fromEntries(
  USE_RELATIONS.map((relation) => [relation, { none: {} }]),
);
export const USED: Prisma.MediaAssetWhereInput = {
  OR: USE_RELATIONS.map((relation) => ({ [relation]: { some: {} } })),
};
