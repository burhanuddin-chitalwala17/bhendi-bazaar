import { z } from "zod";
import type { ReadListing } from "../../channel-listing.repository";
import { skuKey } from "../../listing-match";
import { SOCIAL_ERROR } from "../../social/types";
import type { ListingDetail, ListingSink, TokenSource } from "../listing-read";
import { paiseFromRupees } from "../listing-read";
import { MarketplaceAuthError, MarketplaceRequestError, MarketplaceUnavailableError } from "../marketplace-provider";
import type { ListingSourceReader } from "../listing-source";
import { MetaError, MetaShapeError } from "./errors";
import { createGraphClient, type GraphClient } from "./graph-client";

/**
 * A WhatsApp number's existing catalogue, read as listings (whatsapp-catalogue-import D1): the
 * catalogue attached to the business account, its items paged by Meta's cursor, each keyed on its
 * retailer id. Changes nothing at Meta.
 */

const PAGE_SIZE = 100;
const id = z.union([z.string(), z.number()]).transform(String);

const CATALOGS = z.object({ data: z.array(z.object({ id }).passthrough()) }).passthrough();

const ITEM = z
  .object({
    id,
    retailer_id: z.string().optional(),
    name: z.string().optional(),
    description: z.string().optional(),
    price: z.string().optional(),
    image_url: z.string().optional(),
    additional_image_urls: z.array(z.string()).optional(),
    retailer_product_group_id: z.string().optional(),
  })
  .passthrough();
type Item = z.infer<typeof ITEM>;

const ITEMS = z
  .object({
    data: z.array(ITEM),
    paging: z.object({ cursors: z.object({ after: z.string().optional() }).optional(), next: z.string().optional() }).optional(),
  })
  .passthrough();

const LIST_FIELDS = "id,retailer_id,name,price,image_url,retailer_product_group_id";
const DETAIL_FIELDS = "id,name,description,image_url,additional_image_urls";

/**
 * Meta's price as paise, or null when it is not plainly rupees (spec hazard: "Rs 1,299/-" is never
 * guessed). Meta formats it with a currency mark: "₹1,299.00", "1299.00 INR", "Rs. 1,299".
 */
export function paiseFromCataloguePrice(price: string | undefined): number | null {
  if (!price) return null;
  const bare = price
    .trim()
    .replace(/^(₹|rs\.?|inr)\s*/i, "")
    .replace(/\s*inr$/i, "");
  return paiseFromRupees(bare);
}

/** One item as a listing row; an item without a retailer id is keyed on Meta's own id. */
export function listingOfItem(item: Item): ReadListing {
  const sku = item.retailer_id?.trim() || item.id;
  const group = item.retailer_product_group_id?.trim() || null;
  return {
    sku,
    skuKey: skuKey(sku),
    externalId: item.id,
    title: item.name?.trim() || null,
    imageUrl: item.image_url ?? null,
    status: null,
    pricePaise: paiseFromCataloguePrice(item.price),
    quantity: null,
    // A group of one is no group (Q3: grouped items settle one by one, with a hint).
    parentSku: group && group !== sku ? group : null,
    parentTitle: null,
    variationAxis: null,
  };
}

/** Meta's failures in the words the listing read already handles (channel-import D8). */
function asReadError(error: unknown): unknown {
  if (error instanceof MetaShapeError) return new MarketplaceRequestError(200, error.message);
  if (!(error instanceof MetaError)) return error;
  if (error.code === SOCIAL_ERROR.AUTH) return new MarketplaceAuthError("revoked");
  if (error.code === SOCIAL_ERROR.PERMISSION || error.code === SOCIAL_ERROR.REFUSED) return new MarketplaceRequestError(403, error.step);
  return new MarketplaceUnavailableError(null);
}

export function catalogueRead(graph: GraphClient = createGraphClient()): ListingSourceReader {
  async function catalogueOf(token: string, businessId: string): Promise<string | null> {
    const { data } = await graph.call(
      { host: "facebook", method: "GET", path: `/${encodeURIComponent(businessId)}/product_catalogs`, step: "wa.catalogue-find", token, query: { fields: "id" } },
      CATALOGS,
    );
    return data.data[0]?.id ?? null;
  }

  return {
    async readListings(token: TokenSource, businessId: string | null, sink: ListingSink): Promise<void> {
      if (!businessId) throw new MarketplaceRequestError(404, "wa.catalogue-find");
      try {
        const catalogueId = await catalogueOf(await token(), businessId);
        // No catalogue reads as one with no items: nothing to settle (R1).
        if (!catalogueId) return await sink.batch([], { done: 0, total: 0 });
        let after: string | undefined;
        let done = 0;
        for (;;) {
          const { data } = await graph.call(
            {
              host: "facebook",
              method: "GET",
              path: `/${encodeURIComponent(catalogueId)}/products`,
              step: "wa.catalogue-read",
              token: await token(),
              query: { fields: LIST_FIELDS, limit: PAGE_SIZE, after },
            },
            ITEMS,
          );
          done += data.data.length;
          await sink.batch(data.data.map(listingOfItem), { done, total: null });
          after = data.paging?.next ? data.paging.cursors?.after : undefined;
          if (!after || data.data.length === 0) return;
        }
      } catch (error) {
        throw asReadError(error);
      }
    },

    async listingDetail(token: TokenSource, _businessId: string | null, listing: { sku: string; externalId: string | null }): Promise<ListingDetail> {
      if (!listing.externalId) return { title: null, description: null, photoUrls: [] };
      try {
        const { data } = await graph.call(
          { host: "facebook", method: "GET", path: `/${encodeURIComponent(listing.externalId)}`, step: "wa.catalogue-item", token: await token(), query: { fields: DETAIL_FIELDS } },
          ITEM,
        );
        return {
          title: data.name?.trim() || null,
          description: data.description?.trim() || null,
          photoUrls: [data.image_url, ...(data.additional_image_urls ?? [])].filter((u): u is string => !!u),
        };
      } catch (error) {
        throw asReadError(error);
      }
    },
  };
}
