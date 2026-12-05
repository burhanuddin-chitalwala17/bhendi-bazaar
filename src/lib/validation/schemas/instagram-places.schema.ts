import { z } from "zod";
import { IG_PLACE_QUERY_MAX } from "@server/channels/instagram-fields.types";

/** The Location search's query (instagram-publishing D5). */
export const instagramPlaceQuerySchema = z.object({ q: z.string().trim().max(IG_PLACE_QUERY_MAX).default("") });
