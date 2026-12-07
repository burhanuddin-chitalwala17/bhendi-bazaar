import { apiRequest } from "@/lib/api-client";
import type { ChannelValueMappingInput } from "@/lib/validation/schemas/channel-mapping.schema";
import type { FieldMapRemoveInput, FieldMapSaveInput } from "@/lib/validation/schemas/field-map.schema";
import type { OrgChannelsParsed } from "@/lib/validation/schemas/org-channels.schema";
import type { ChannelListingDTO, LeftOffReason, SettlePickerProductDTO, SettleResultDTO } from "@server/channels/channel-connection.types";
import type { SettleListingFormValues } from "@/lib/validation/schemas/settle-listing.schema";
import type { ChannelTypeChangeInput } from "@/lib/validation/schemas/channel-mapping.schema";
import type { Channel } from "@server/shared/channels";
import type { SocialPlatform } from "@server/channels/social/types";
import type { CatalogueDetailsDTO, CatalogueSyncNowDTO, WhatsAppCatalogueDTO } from "@server/channels/whatsapp-catalogue/catalogue-view.types";
import type { ConnectResult, WhatsAppSignupStart } from "@server/channels/channel-connection.types";
import type { WhatsAppSignupInput } from "@/lib/validation/schemas/whatsapp-signup.schema";
import type { MarketplaceFactsChangeInput } from "@/lib/validation/schemas/marketplace-facts.schema";
import type { FillNowOutcome } from "@server/channels/channel-facts.types";
import type { FamilySettleFormValues } from "@/lib/validation/schemas/family-settle.schema";
import type { FamilySettleResultDTO } from "@server/channels/channel-family.types";
import type { LocationMatchInput, StockSyncChangeInput } from "@/lib/validation/schemas/stock-sync.schema";

export const channelsApiClient = {
  /** Where one channel field's value comes from (listing-model/field-maps R6). */
  saveFieldMap(map: FieldMapSaveInput) {
    return apiRequest("/api/admin/field-maps", { method: "PUT", body: map });
  },

  /** Removes one field map (field-maps Q24). */
  removeFieldMap(key: FieldMapRemoveInput) {
    return apiRequest("/api/admin/field-maps", { method: "DELETE", body: key });
  },

  /** Records what a channel calls one of our values (ADR-0045). */
  mapValue(mapping: ChannelValueMappingInput) {
    return apiRequest("/api/admin/channels/values", { method: "PUT", body: mapping });
  },

  /** That a type does not sell on a channel, or takes it back (channel-registry D12). */
  setNotSold(body: { channel: Channel; productType: string; kind: string | null; notSold: boolean }) {
    return apiRequest("/api/admin/channels/not-sold", { method: "PUT", body });
  },

  /** Where an org sells. */
  saveOrgChannels(orgId: string, data: OrgChannelsParsed) {
    return apiRequest(`/api/org/${orgId}/channels`, { method: "PUT", body: data });
  },

  /** A link, not a request: the browser follows it to the marketplace's consent page (connectors D5). */
  connectUrl(orgId: string, channel: Channel | SocialPlatform) {
    return `/api/org/${orgId}/channels/${channel}/connect`;
  },

  /** Stop acting for the shop on this marketplace (connectors R7). */
  disconnect(orgId: string, channel: Channel | SocialPlatform) {
    return apiRequest(`/api/org/${orgId}/channels/${channel}/connection`, { method: "DELETE" });
  },

  /** "Check now": one read against the marketplace, recorded (connectors D7). */
  checkNow(orgId: string, channel: Channel | SocialPlatform) {
    return apiRequest<{ result: "ok" | "needs_reconnect" | "unreachable" }>(
      `/api/org/${orgId}/channels/${channel}/connection/check`,
      { method: "POST" },
    );
  },

  /** Open a WhatsApp sign-up attempt: the state and ids Meta's pop-up opens with (connect-whatsapp D1). */
  whatsappStart(orgId: string) {
    return apiRequest<WhatsAppSignupStart>(`/api/org/${orgId}/channels/whatsapp/connect`, { method: "POST" });
  },

  /** Whether WhatsApp setup is still running, for the card's poll (connect-whatsapp ux.md "Setting up"). */
  whatsappSettingUp(orgId: string) {
    return apiRequest<{ settingUp: boolean }>(`/api/org/${orgId}/channels/whatsapp/connection`);
  },

  /** The WhatsApp catalogue's line and details (whatsapp-catalogue D7); both null with no live catalogue. */
  whatsappCatalogue(orgId: string, signal?: AbortSignal) {
    return apiRequest<{ line: WhatsAppCatalogueDTO | null; details: CatalogueDetailsDTO | null }>(`/api/org/${orgId}/channels/whatsapp/catalogue`, { signal });
  },

  /** The line's counts alone, for the card's polls (first use, Sync now). */
  whatsappCatalogueLine(orgId: string, signal?: AbortSignal) {
    return apiRequest<{ line: WhatsAppCatalogueDTO | null }>(`/api/org/${orgId}/channels/whatsapp/catalogue?part=line`, { signal });
  },

  /** "Sync now" on the WhatsApp catalogue line (whatsapp-catalogue D7). */
  whatsappCatalogueSync(orgId: string) {
    return apiRequest<CatalogueSyncNowDTO>(`/api/org/${orgId}/channels/whatsapp/catalogue/sync`, { method: "POST" });
  },

  /** What Meta's pop-up returned; the server confirms it with Meta before claiming the number. */
  whatsappSignup(body: WhatsAppSignupInput) {
    return apiRequest<{ result: ConnectResult }>("/api/channels/whatsapp/signup", { method: "POST", body });
  },

  /** "Done" on Instagram's Turn on replies sheet: the step waits for the first message (connect-instagram D3). */
  repliesTurnedOn(orgId: string) {
    return apiRequest(`/api/org/${orgId}/channels/instagram/replies`, { method: "POST" });
  },

  /** "Read again": queue a read of every listing (channel-import R2). */
  readListings(orgId: string, channel: Channel | SocialPlatform) {
    return apiRequest(`/api/org/${orgId}/channels/${channel}/listings/read`, { method: "POST" });
  },

  /** Done on the WhatsApp Listings page: the settled catalogue handed over once (whatsapp-catalogue-import D4). */
  settleWhatsAppDone(orgId: string) {
    return apiRequest<{ result: { started: boolean } }>(`/api/org/${orgId}/channels/whatsapp/settle/done`, { method: "POST" });
  },
  /** Skip on the card when the WhatsApp catalogue could not be read (whatsapp-catalogue-import D6). */
  settleWhatsAppSkip(orgId: string) {
    return apiRequest<{ result: { started: boolean } }>(`/api/org/${orgId}/channels/whatsapp/settle/skip`, { method: "POST" });
  },

  /** Undo a link; no later read links it again by itself (channel-import Q5). */
  unlinkListing(orgId: string, channel: Channel | SocialPlatform, id: string) {
    return apiRequest(`/api/org/${orgId}/channels/${channel}/listings/${id}/unlink`, { method: "POST" });
  },

  /** Restore the SKU match the owner removed (channel-import Q16). */
  linkBackListing(orgId: string, channel: Channel | SocialPlatform, id: string) {
    return apiRequest<{ listing: ChannelListingDTO }>(
      `/api/org/${orgId}/channels/${channel}/listings/${id}/link-back`,
      { method: "POST" },
    );
  },

  /** One command on a product's "Facts from {marketplace}" card (marketplace-facts D8). */
  changeMarketplaceFacts(orgId: string, channel: Channel, listingId: string, change: MarketplaceFactsChangeInput) {
    return apiRequest<{ ok: true; outcome?: FillNowOutcome }>(`/api/org/${orgId}/channels/${channel}/listings/${listingId}/facts`, {
      method: "POST",
      body: change,
    });
  },

  /** Make one family of several listings, or add them to one (family-merge D3). */
  settleFamily(orgId: string, body: FamilySettleFormValues) {
    return apiRequest<{ result: FamilySettleResultDTO }>(`/api/org/${orgId}/channels/family`, { method: "POST", body });
  },

  /** "Not one item" on a suggested group (family-merge Q21). */
  dismissGroup(orgId: string, channel: Channel | SocialPlatform, listingIds: string[]) {
    return apiRequest(`/api/org/${orgId}/channels/${channel}/listings/dismiss-group`, { method: "POST", body: { listingIds } });
  },

  /** Stock sync's switch (inventory-sync D6). */
  changeStockSync(orgId: string, channel: Channel, change: StockSyncChangeInput) {
    return apiRequest(`/api/org/${orgId}/channels/${channel}/stock-sync`, { method: "PUT", body: change });
  },

  /** The owner's location matches (inventory-sync Q15). */
  matchLocations(orgId: string, channel: Channel, body: LocationMatchInput) {
    return apiRequest(`/api/org/${orgId}/channels/${channel}/locations`, { method: "PUT", body });
  },

  /** Leave a listing off Bhendi Bazaar (product-merge Q9). */
  leaveOffListing(orgId: string, channel: Channel | SocialPlatform, id: string, reason?: LeftOffReason) {
    return apiRequest(`/api/org/${orgId}/channels/${channel}/listings/${id}/leave-off`, { method: "POST", body: reason ? { reason } : {} });
  },

  /** Back to the to-do (product-merge Q9). */
  bringBackListing(orgId: string, channel: Channel | SocialPlatform, id: string) {
    return apiRequest(`/api/org/${orgId}/channels/${channel}/listings/${id}/bring-back`, { method: "POST" });
  },

  /** Add listings as a new product, or match them to one (product-merge D4). */
  settle(orgId: string, body: SettleListingFormValues) {
    return apiRequest<{ result: SettleResultDTO }>(`/api/org/${orgId}/channels/settle`, { method: "POST", body });
  },

  /** The match picker's products: similar names first, then the search (product-merge Q22). */
  settlePickerProducts(orgId: string, listingId: string, search: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ listing: listingId, ...(search ? { q: search } : {}) });
    return apiRequest<{ similar: SettlePickerProductDTO[]; all: SettlePickerProductDTO[] }>(
      `/api/org/${orgId}/channels/settle/products?${query.toString()}`,
      { signal },
    );
  },

  /** Copy a listing's photos onto its product again (product-merge Q21). */
  retryListingPhotos(orgId: string, channel: Channel | SocialPlatform, id: string) {
    return apiRequest(`/api/org/${orgId}/channels/${channel}/listings/${id}/photos/retry`, { method: "POST" });
  },

  /** Add, remove or mark the publishing marketplace type for one of our types (marketplace-facts Q26). */
  changeChannelType(change: ChannelTypeChangeInput) {
    return apiRequest<{ id?: string; ok?: boolean }>("/api/admin/channels/types", { method: "PUT", body: change });
  },
};
