import { apiRequest } from "@/lib/api-client";
import type { ProductVideoStatusDto } from "@server/catalog/media";

/** An uploaded video's processing, asked of whichever portal's route the editor was given. */
export const videoStatusApiClient = {
  statuses(url: string, refs: string[], signal?: AbortSignal): Promise<ProductVideoStatusDto[]> {
    return apiRequest<ProductVideoStatusDto[]>(url, { method: "POST", body: { refs }, signal });
  },
};
