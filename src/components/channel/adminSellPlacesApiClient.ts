import { apiRequest } from "@/lib/api-client";
import type { SellPlacesDTO } from "@server/channels/sell-places.types";
import type { SellPlacesPreviewBody } from "@/lib/validation/schemas/sell-places.schema";

const base = (productId: string) => `/api/admin/products/${encodeURIComponent(productId)}/sell-places`;

/** The team's twin of `sellPlacesApiClient` (sale-preview D1): the same shapes, for the product's own shop. */
export const adminSellPlacesApiClient = {
  places(productId: string, signal?: AbortSignal): Promise<SellPlacesDTO> {
    return apiRequest<SellPlacesDTO>(base(productId), { signal });
  },

  preview(productId: string, values: SellPlacesPreviewBody, signal?: AbortSignal): Promise<SellPlacesDTO> {
    return apiRequest<SellPlacesDTO>(`${base(productId)}/preview`, { method: "POST", body: values, signal, retrySafe: true });
  },
};
