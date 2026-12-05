import { IG_PLACE_QUERY_MIN } from "./instagram-fields.types";
import { instagramPlaces, type IgPlace } from "./providers/meta/instagram-places";

export type { IgPlace } from "./providers/meta/instagram-places";


/** The composer's Location search (instagram-publishing D5): a query too short to mean a place asks Meta nothing. */
export function instagramPlaceSearch(places: Pick<ReturnType<typeof instagramPlaces>, "search"> = instagramPlaces()) {
  return {
    async search(orgId: string, query: string): Promise<IgPlace[]> {
      const q = query.trim();
      if (q.length < IG_PLACE_QUERY_MIN) return [];
      return await places.search(q, orgId);
    },
  };
}
