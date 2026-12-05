import type { ListingDetail, ListingSink, TokenSource } from "./listing-read";

/**
 * What the Listings and Settle pages need of a listing source (whatsapp-catalogue-import D1, Q5):
 * every marketplace provider is one, and so is a WhatsApp number's catalogue. `accountId` is the
 * marketplace's account id, or WhatsApp's business account id.
 */
export interface ListingSourceReader {
  readListings(token: TokenSource, accountId: string | null, sink: ListingSink): Promise<void>;
  listingDetail(token: TokenSource, accountId: string | null, listing: { sku: string; externalId: string | null }): Promise<ListingDetail>;
}
