/**
 * What a product's marketplace listing screens read (channel-listings, marketplace-publish). A read
 * that throws costs its block, not the page: the product page still opens.
 */

import { platformListingService } from "@server/channels/platform-listing.service";
import { listingPublishService } from "@server/channels/listing-publish.service";
import { listingCreateService } from "@server/channels/listing-create.service";
import type { ListingScreenDTO, ProductListingSummaryDTO, ReviewDTO } from "@server/channels/platform-listing.types";
import { NotFoundError } from "@server/shared/domain-error";
import { requestService } from "@server/requests/request.service";
import type { ShopTicketDTO } from "@server/requests/request.types";
import { sellPlacesService } from "@server/channels/sell-places.service";
import { SELL_STATE, type ListingRefusalDTO, type SellPlacesDTO } from "@server/channels/sell-places.types";
import { LISTING_STATUS } from "@server/channels/platform-listing.types";

export const platformListingDAL = {
  /** The listing screen; null when the product has no listing on that marketplace. */
  async screen(orgId: string, productId: string, channel: string): Promise<ListingScreenDTO | null> {
    try {
      return await platformListingService.screen(orgId, productId, channel);
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  },

  /** The shop's tickets for one product (setup-requests R4); none when the read fails, so the screen still opens. */
  async tickets(orgId: string, productId: string): Promise<ShopTicketDTO[]> {
    try {
      return await requestService.forShop(orgId, { productIds: [productId], take: 10 });
    } catch (error) {
      console.error("[Listing] tickets read failed:", error instanceof Error ? error.name : error);
      return [];
    }
  },

  /** Each connected marketplace's status for the product's On marketplaces block. */
  async summaries(orgId: string, productId: string): Promise<ProductListingSummaryDTO[]> {
    try {
      return await platformListingService.summaries(orgId, productId);
    } catch (error) {
      console.error("[Product] listing summaries read failed:", error instanceof Error ? error.name : error);
      return [];
    }
  },

  /**
   * "Where it's selling" on the product's page (sale-preview D7, P7): each marketplace and feed as the places read gives them, and the reason
   * each turned-down listing carries. Fails alone: with no read the page shows what it knew before, never an error page.
   */
  async whereSelling(orgId: string, productId: string): Promise<{ places: SellPlacesDTO | null; refusals: Record<string, ListingRefusalDTO> }> {
    try {
      const places = await sellPlacesService.forProduct(orgId, productId);
      const refused = places.marketplaces.filter((m) => m.status?.status === LISTING_STATUS.ATTENTION && m.state !== SELL_STATE.LOCKED);
      const reads = await Promise.all(refused.map(async (m) => [m.channel, await sellPlacesService.refusal(orgId, productId, m.channel).catch(() => null)] as const));
      return { places, refusals: Object.fromEntries(reads.filter((r): r is readonly [typeof r[0], ListingRefusalDTO] => r[1] !== null)) };
    } catch (error) {
      console.error("[Product] where it's selling read failed:", error instanceof Error ? error.name : error);
      return { places: null, refusals: {} };
    }
  },

  /** Review and publish: every listing with changes on a marketplace, or one (marketplace-publish R1, R2). */
  async review(orgId: string, channel: string, listingId?: string): Promise<ReviewDTO | null> {
    try {
      return await listingPublishService.review(orgId, channel, listingId);
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  },

  /** How many listings on a marketplace have changes waiting, for the Listings page bar. */
  async waitingCount(orgId: string, channel: string): Promise<number> {
    try {
      return (await listingPublishService.review(orgId, channel)).listings.length;
    } catch (error) {
      console.error("[Listings] waiting count read failed:", error instanceof Error ? error.name : error);
      return 0;
    }
  },

  /** What "Put on Amazon" opens with; null when the product or marketplace is not the shop's. */
  async createStart(orgId: string, productId: string, channel: string) {
    try {
      return await listingCreateService.startInfo(orgId, productId, channel);
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  },
};
