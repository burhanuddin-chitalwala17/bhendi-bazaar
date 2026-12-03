/**
 * What the composer holds of an Instagram destination's fields (instagram-publishing D5), as the plug's
 * schema in `instagram/fields.ts` parses them; that file checks it stays assignable to this.
 */
export const IG_ASPECT = { SQUARE: "SQUARE", PORTRAIT: "PORTRAIT" } as const;
export type IgAspect = (typeof IG_ASPECT)[keyof typeof IG_ASPECT];
export const IG_COLLABORATOR_LIMIT = 3;
/** Shorter than this, a place search names half the country. */
export const IG_PLACE_QUERY_MIN = 2;
export const IG_PLACE_QUERY_MAX = 80;

export interface IgUserTagDTO {
  /** Which picture of the post, from 0. */
  image: number;
  handle: string;
  /** Where on the picture, 0–1 from the left and the top. */
  x: number;
  y: number;
}

export interface InstagramFieldsDTO {
  aspect: IgAspect;
  userTags: IgUserTagDTO[];
  collaborators: string[];
  locationId: string | null;
  locationName: string | null;
}

/** One place the Location search found. */
export interface IgPlaceDTO {
  id: string;
  name: string;
  where: string;
}
