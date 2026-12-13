import type { ListingSource, MarketplaceChannel } from "../channel-connection.types";
import type { MarketplaceProvider } from "./marketplace-provider";
import type { ListingSourceReader } from "./listing-source";
import { amazonProvider } from "./amazon/amazon.provider";
import { flipkartProvider } from "./flipkart/flipkart.provider";
import { catalogueRead } from "./meta/catalogue-read";

const PROVIDERS: Readonly<Record<MarketplaceChannel, MarketplaceProvider>> = {
  amazon: amazonProvider,
  flipkart: flipkartProvider,
};

export const providerFor = (channel: MarketplaceChannel): MarketplaceProvider => PROVIDERS[channel];

const SOURCES: Readonly<Record<ListingSource, ListingSourceReader>> = { ...PROVIDERS, whatsapp: catalogueRead() };

/** Who reads a source's listings and one listing's content: a marketplace, or a WhatsApp catalogue. */
export const sourceFor = (channel: ListingSource): ListingSourceReader => SOURCES[channel];
