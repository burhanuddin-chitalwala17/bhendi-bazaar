import { apiRequest } from "@/lib/api-client";
import type { EnhancementDto } from "@server/content/enhancement.types";

/** The two scene pictures made without being asked for (auto-listing ux.md step 3). */
export const autoScenesApiClient = {
  start(orgId: string, productId: string, signal?: AbortSignal): Promise<{ runs: EnhancementDto[] }> {
    return apiRequest(`/api/org/${encodeURIComponent(orgId)}/products/${encodeURIComponent(productId)}/auto-scenes`, { method: "POST", signal });
  },
};
