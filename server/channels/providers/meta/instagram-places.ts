import { z } from "zod";
import { createGraphClient, type GraphClient } from "./graph-client";
import { metaAppId, metaAppSecret } from "./settings";
import type { IgPlaceDTO } from "../../instagram-fields.types";

/**
 * Instagram's place search (instagram-publishing D5, decisions Q19): a post's `location_id` is a Facebook
 * Page with a location, found by Pages Search under the app's own token, so no shop token is spent.
 */

const PAGES = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      location: z.object({ city: z.string().optional(), country: z.string().optional() }).passthrough().optional(),
    }).passthrough(),
  ),
});

export type IgPlace = IgPlaceDTO;

export const IG_PLACES_MAX = 10;

export function instagramPlaces(graph: GraphClient = createGraphClient({ appSecret: metaAppSecret })) {
  return {
    async search(q: string, orgId: string): Promise<IgPlace[]> {
      const { data } = await graph.call(
        {
          host: "facebook",
          method: "GET",
          path: "/pages/search",
          step: "ig.place-search",
          token: `${metaAppId()}|${metaAppSecret()}`,
          query: { q, fields: "id,name,location", limit: IG_PLACES_MAX },
          context: { orgId },
        },
        PAGES,
      );
      // Only a page with a location can be a post's place.
      return data.data
        .filter((p) => p.location)
        .map((p) => ({ id: p.id, name: p.name, where: [p.location?.city, p.location?.country].filter(Boolean).join(", ") }));
    },
  };
}
