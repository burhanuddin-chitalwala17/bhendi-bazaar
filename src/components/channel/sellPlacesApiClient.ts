import { apiRequest } from "@/lib/api-client";
import type { MarketplaceChannel } from "@server/channels/channel-connection.types";
import type { KeptChannelsDTO, ListingRefusalDTO, SellPlacesDTO } from "@server/channels/sell-places.types";
import type { AddSellPlacesBody, SellPlacesPreviewBody } from "@/lib/validation/schemas/sell-places.schema";

const base = (orgId: string, productId: string) => `/api/org/${encodeURIComponent(orgId)}/products/${encodeURIComponent(productId)}/sell-places`;

/** "Where it will sell" from the browser (sale-preview D1). Literal paths, so the reachability guard sees its callers. */
export const sellPlacesApiClient = {
  /** The product as saved. */
  places(orgId: string, productId: string, signal?: AbortSignal): Promise<SellPlacesDTO> {
    return apiRequest<SellPlacesDTO>(base(orgId, productId), { signal });
  },

  /** Adds marketplaces to a product on sale; answers which were kept and which dropped with why (D4). */
  add(orgId: string, productId: string, channels: AddSellPlacesBody["channels"]): Promise<KeptChannelsDTO> {
    return apiRequest<KeptChannelsDTO>(base(orgId, productId), { method: "POST", body: { channels } });
  },

  /** With the device's unsaved values (Q12); a read, so it is safe to repeat. */
  preview(orgId: string, productId: string, values: SellPlacesPreviewBody, signal?: AbortSignal): Promise<SellPlacesDTO> {
    return apiRequest<SellPlacesDTO>(`${base(orgId, productId)}/preview`, { method: "POST", body: values, signal, retrySafe: true });
  },

  /** What the marketplace turned the listing down for, each issue with the fact that answers it, or null (sale-preview D6); a read. */
  refusal(orgId: string, productId: string, channel: MarketplaceChannel, signal?: AbortSignal): Promise<{ refusal: ListingRefusalDTO | null }> {
    return apiRequest<{ refusal: ListingRefusalDTO | null }>(`${base(orgId, productId)}/refusal?channel=${encodeURIComponent(channel)}`, { signal, retrySafe: true });
  },
};
