import { z } from "zod";
import { CHANNEL, CHANNEL_LABELS, type Channel } from "@server/shared/channels";
import type { StockSyncState } from "./channel-stock.types";
import { SOCIAL_PLATFORM, SOCIAL_PLATFORM_LABELS, type SocialPlatform } from "./social/types";
import type { SettleFactsDTO, SettleTypeDTO } from "./channel-facts.types";
import type { ChecklistStepDTO, WhatsAppStep } from "./social/checklist";
import type { WhatsAppCatalogueDTO } from "./whatsapp-catalogue/catalogue-view.types";

/**
 * The shapes the channels domain answers with (channel-connectors TRD). Nothing here carries a
 * credential: tokens never leave this domain.
 */

/** The marketplaces a shop connects by consent. Meesho has no public API (INTEGRATIONS.md). */
export const MARKETPLACE_CHANNELS = [CHANNEL.AMAZON, CHANNEL.FLIPKART] as const;
export type MarketplaceChannel = (typeof MARKETPLACE_CHANNELS)[number];

export const isMarketplaceChannel = (value: string): value is MarketplaceChannel =>
  (MARKETPLACE_CHANNELS as readonly string[]).includes(value);

// Re-exported so a read model outside channels names the platforms through the public surface.
export { SOCIAL_PLATFORM, SOCIAL_PLATFORM_LABELS, type SocialPlatform } from "./social/types";
/**
 * Whose listings the Listings and Settle pages show: a marketplace's, or a WhatsApp number's existing
 * catalogue, settled once (whatsapp-catalogue-import D1, Q5).
 */
export const LISTING_SOURCES = [...MARKETPLACE_CHANNELS, SOCIAL_PLATFORM.WHATSAPP] as const;
export type ListingSource = (typeof LISTING_SOURCES)[number];

export const isListingSource = (value: string): value is ListingSource => (LISTING_SOURCES as readonly string[]).includes(value);

export const LISTING_SOURCE_LABELS: Record<ListingSource, string> = {
  [CHANNEL.AMAZON]: CHANNEL_LABELS[CHANNEL.AMAZON],
  [CHANNEL.FLIPKART]: CHANNEL_LABELS[CHANNEL.FLIPKART],
  [SOCIAL_PLATFORM.WHATSAPP]: SOCIAL_PLATFORM_LABELS[SOCIAL_PLATFORM.WHATSAPP],
};

/**
 * Settling a WhatsApp number's existing catalogue (whatsapp-catalogue-import D1, D4): OPEN once a read
 * found items; DONE once handed over, or when the read found none, so there is nothing to settle (Q6).
 */
export const SETTLE_STATE = { OPEN: "OPEN", PUSHING: "PUSHING", DONE: "DONE", UNREADABLE: "UNREADABLE" } as const;
export type SettleState = (typeof SETTLE_STATE)[keyof typeof SETTLE_STATE];

/** What a `ChannelConnection` may be to: a marketplace, or a social platform (ADR-0068). */
export type ConnectionChannel = MarketplaceChannel | SocialPlatform;

/** What a `ChannelConnection` row stores (D2). The rest of a card's state is derived on read. */
export const CONNECTION_STATE = {
  CONNECTED: "CONNECTED",
  NEEDS_RECONNECT: "NEEDS_RECONNECT",
  DISCONNECTED: "DISCONNECTED",
  /** WhatsApp after Meta's pop-up, while the setup job makes the number ready (connect-whatsapp D2, D3). */
  SETTING_UP: "SETTING_UP",
  /** WhatsApp setup ran out of retries; nothing is half-done and the shop tries again (connect-whatsapp R6). */
  SETUP_FAILED: "SETUP_FAILED",
} as const;
export type ConnectionState = (typeof CONNECTION_STATE)[keyof typeof CONNECTION_STATE];

/** Why a connection needs the shop. A code, never marketplace text (D6). */
export const CONNECTION_ERROR = {
  /** The marketplace refused our access when we used it. */
  REJECTED: "rejected",
  /** The renewal credential lapsed (Flipkart's 180 days). */
  EXPIRED: "expired",
  /** The shop removed our app on the marketplace. */
  REVOKED: "revoked",
  /** The marketplace account is already connected to another shop (channel-import Q10). */
  OTHER_SHOP: "other_shop",
  /** WhatsApp offboarded the number: the Business app was set up again on another phone (connect-whatsapp R11). */
  OFFBOARDED: "offboarded",
  /** The shop removed our app inside Instagram or Meta (meta-foundation D6). */
  REMOVED_IN_APP: "removed_in_app",
  /** WhatsApp setup could not finish after Meta's pop-up; nothing is kept and the shop tries again (connect-whatsapp R6). */
  SETUP_FAILED: "setup_failed",
} as const;
export type ConnectionError = (typeof CONNECTION_ERROR)[keyof typeof CONNECTION_ERROR];

/** A platform's notice that our access ended: the stored access goes, and retention counts from it (privacy policy §4, §7). */
export const REMOVAL_REASONS = [CONNECTION_ERROR.REMOVED_IN_APP, CONNECTION_ERROR.OFFBOARDED] as const;
export type RemovalReason = (typeof REMOVAL_REASONS)[number];

/** Every state a channel card can show (ux.md, "State matrix — Marketplace card"). */
export const CARD_STATE = {
  ALWAYS_ON: "always_on",
  FEED_ON: "feed_on",
  FEED_OFF: "feed_off",
  NOT_CONNECTED: "not_connected",
  CONNECTED: "connected",
  RENEWAL_DUE: "renewal_due",
  NEEDS_RECONNECT: "needs_reconnect",
  UNAVAILABLE: "unavailable",
  FULL: "full",
  /** WhatsApp after Meta's pop-up, while setup runs (connect-whatsapp ux.md "Setting up"). */
  SETTING_UP: "setting_up",
} as const;
export type CardState = (typeof CARD_STATE)[keyof typeof CARD_STATE];

/** Every way back from a marketplace's consent page (D6). The page maps each to ux.md's copy. */
export const CONNECT_RESULT = {
  CONNECTED: "connected",
  CANCELLED: "cancelled",
  EXPIRED: "expired",
  OTHER_SESSION: "other_session",
  OTHER_SHOP: "other_shop",
  DIFFERENT_ACCOUNT: "different_account",
  UNREACHABLE: "unreachable",
  FULL: "full",
  UNAVAILABLE: "unavailable",
  /** An Instagram personal account: nothing stored (connect-instagram R3). */
  PERSONAL: "personal",
} as const;
export type ConnectResult = (typeof CONNECT_RESULT)[keyof typeof CONNECT_RESULT];

export const isConnectResult = (value: string): value is ConnectResult =>
  (Object.values(CONNECT_RESULT) as string[]).includes(value);

export interface ChannelCardDTO {
  channel: Channel;
  label: string;
  state: CardState;
  /** Who connected, or last disconnected, and when (ISO). */
  connectedBy: string | null;
  connectedAt: string | null;
  disconnectedBy: string | null;
  disconnectedAt: string | null;
  lastCheckedAt: string | null;
  /** True when the last successful contact is older than a day (ux.md "Stale"). */
  stale: boolean;
  /** The listing read, and what it found (channel-import). Null for channels with no listings. */
  read: ChannelReadDTO | null;
  listings: { total: number; linked: number; toSettle: number } | null;
  /** Amazon only: the date its yearly re-approval falls due (ISO). */
  reapproveBy: string | null;
  reason: ConnectionError | null;
  /** Stock sync, on by itself once connected (inventory-sync Q28); paused only by the shop. Null when not connected. */
  stockSync: StockSyncState | null;
}

/** The Instagram account kinds that connect (connect-instagram R3); a personal account stores nothing. */
export const SOCIAL_ACCOUNT_KIND = { BUSINESS: "business", CREATOR: "creator" } as const;
export type SocialAccountKind = (typeof SOCIAL_ACCOUNT_KIND)[keyof typeof SOCIAL_ACCOUNT_KIND];

/**
 * How a WhatsApp number joined (connect-whatsapp R2, R3): kept on the WhatsApp Business app
 * (coexistence), or moved fully to the Cloud API. Setup's steps differ by it (D3).
 */
export const WHATSAPP_NUMBER_KIND = { COEXISTENCE: "coexistence", CLOUD: "cloud" } as const;
export type WhatsAppNumberKind = (typeof WHATSAPP_NUMBER_KIND)[keyof typeof WHATSAPP_NUMBER_KIND];

/** Where a shop's WhatsApp number's phone contacts stand, for audience (R7, D7). No token, no ids. */
export interface WhatsAppContactSyncDTO {
  coexistence: boolean;
  settingUp: boolean;
  syncStartedAt: Date | null;
}

/**
 * The setup job's steps in order (connect-whatsapp D3); the cursor holds the last one done. Contact
 * sync runs for a coexistence number only, registration for a new one only; the health read and the
 * turn to Connected are one last step, committed together.
 */
export const SETUP_STEP = {
  SUBSCRIBED: "subscribed",
  CONTACTS: "contacts",
  REGISTERED: "registered",
} as const;
export type SetupStep = (typeof SETUP_STEP)[keyof typeof SETUP_STEP];

/** Meta's quality rating for a number (connect-whatsapp Q8); anything else Meta sends reads as UNKNOWN. */
export const NUMBER_QUALITY = { GREEN: "GREEN", YELLOW: "YELLOW", RED: "RED", UNKNOWN: "UNKNOWN" } as const;
export type NumberQuality = (typeof NUMBER_QUALITY)[keyof typeof NUMBER_QUALITY];

/** A number's health as last read from Meta (D5), stored on the connection; parsed on every read. */
export const numberHealth = z.object({
  displayNumber: z.string().nullable(),
  displayName: z.string().nullable(),
  quality: z.enum(Object.values(NUMBER_QUALITY) as [NumberQuality, ...NumberQuality[]]).nullable(),
  tier: z.string().nullable(),
  paymentSet: z.boolean(),
});
export type NumberHealthDTO = z.infer<typeof numberHealth>;

/** What Meta's pop-up opens with (connect-whatsapp D1): the signed state and the app's public ids, or why not. */
export type WhatsAppSignupStart = { state: string; appId: string; configId: string } | { result: ConnectResult };

/** The Instagram card (connect-instagram ux.md "State matrix — Instagram card"). No token or account id. */
export interface InstagramCardDTO {
  state: typeof CARD_STATE.NOT_CONNECTED | typeof CARD_STATE.CONNECTED | typeof CARD_STATE.NEEDS_RECONNECT;
  label: string;
  /** The @username, without the @; null until connected. */
  username: string | null;
  accountKind: SocialAccountKind | null;
  connectedBy: string | null;
  connectedAt: string | null;
  disconnectedBy: string | null;
  disconnectedAt: string | null;
  lastCheckedAt: string | null;
  stale: boolean;
  reason: ConnectionError | null;
  /** Meta said message access is off, and no message has arrived since (D3): the card's Needs you state. */
  messagesOff: boolean;
  /** Null unless connected (R12). */
  checklist: ChecklistStepDTO[] | null;
}

/** The WhatsApp card (connect-whatsapp ux.md "State matrix — WhatsApp card"). No token, no whole number. */
export interface WhatsAppCardDTO {
  state:
    | typeof CARD_STATE.NOT_CONNECTED
    | typeof CARD_STATE.SETTING_UP
    | typeof CARD_STATE.CONNECTED
    | typeof CARD_STATE.NEEDS_RECONNECT;
  label: string;
  /** Masked on the server: "+91 98•••• 4321" (Q8). */
  number: string | null;
  displayName: string | null;
  quality: NumberQuality | null;
  /** Null until the number's health was read. */
  paymentSet: boolean | null;
  connectedBy: string | null;
  connectedAt: string | null;
  disconnectedBy: string | null;
  disconnectedAt: string | null;
  lastCheckedAt: string | null;
  stale: boolean;
  reason: ConnectionError | null;
  /** The last attempt's setup could not finish (R6): the card offers Try again. */
  setupFailed: boolean;
  /** Null unless connected (R14). */
  checklist: ChecklistStepDTO<WhatsAppStep>[] | null;
  /** The catalogue step's settle (whatsapp-catalogue-import R9, Journey 1); null unless connected. */
  settle: { state: SettleState | null; toSettle: number } | null;
  /** The catalogue line (whatsapp-catalogue D7); null with no live catalogue. */
  catalogue: WhatsAppCatalogueDTO | null;
}

/** What the WhatsApp checklist reads from other domains, gathered by the page (Q32). */
export interface WhatsAppCardFacts {
  limitSet: boolean;
  autoRepliesOn: boolean;
  catalogue: WhatsAppCatalogueDTO | null;
}

export interface ChannelAttentionDTO {
  channel: MarketplaceChannel | SocialPlatform;
  label: string;
  state: typeof CARD_STATE.RENEWAL_DUE | typeof CARD_STATE.NEEDS_RECONNECT;
  reapproveBy: string | null;
}

export interface ChannelsOverviewDTO {
  cards: ChannelCardDTO[];
  /** Instagram's own card, after Meta catalogue (R11); null while Instagram is not open and the shop has no live connection. */
  instagram: InstagramCardDTO | null;
  /** WhatsApp's card, after Instagram's; null while WhatsApp is not open and the shop has no connection. */
  whatsapp: WhatsAppCardDTO | null;
  /** What the dashboard banner shows (spec R9). */
  attention: ChannelAttentionDTO[];
}

/** Where a connect attempt goes next: to the marketplace, or straight back with an outcome. */
export type ConnectStart = { redirectTo: string } | { result: ConnectResult };

/** A listing read's progress, stored on the connection (channel-import D2). */
export const READ_STATE = { RUNNING: "RUNNING", DONE: "DONE", STOPPED: "STOPPED" } as const;
export type ReadState = (typeof READ_STATE)[keyof typeof READ_STATE];

/**
 * A running read silent this long is taken to have died with its worker: another job may claim it,
 * and the owner is offered Read again. Readers report in every few seconds, so this is generous.
 */
export const READ_STALL_MS = 5 * 60_000;

/** Why a read stopped. A code, never marketplace text. */
export const READ_ERROR = {
  /** The marketplace was busy or unreachable; the job retries by itself. */
  BUSY: "busy",
  /** The marketplace refused our access; the shop must reconnect. */
  AUTH: "auth",
  /** The Flipkart account is already connected to another shop (Q10). */
  OTHER_SHOP: "other_shop",
  /** The marketplace refused the read's request itself (a 4xx); retrying will not change it. */
  NOT_ALLOWED: "not_allowed",
  /** The account read is not the one this connection was made with (ux.md: different account). */
  DIFFERENT_ACCOUNT: "different_account",
} as const;
export type ReadError = (typeof READ_ERROR)[keyof typeof READ_ERROR];

/** A listing's status on its marketplace, in our three words. */
export const LISTING_STATUS = { LIVE: "LIVE", INACTIVE: "INACTIVE", INCOMPLETE: "INCOMPLETE" } as const;
export type ListingStatus = (typeof LISTING_STATUS)[keyof typeof LISTING_STATUS];

/** How a listing came to be linked. */
export const LINK_SOURCE = { SKU: "SKU", OWNER: "OWNER" } as const;
export type LinkSource = (typeof LINK_SOURCE)[keyof typeof LINK_SOURCE];

/** Why a listing was left off, when it is not simply the owner's choice (marketplace-facts Q6). The database checks the set. */
export const LEFT_OFF_REASON = { NO_TYPE: "no_type" } as const;
export type LeftOffReason = (typeof LEFT_OFF_REASON)[keyof typeof LEFT_OFF_REASON];

export interface ChannelReadDTO {
  state: ReadState | null;
  total: number | null;
  done: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  error: ReadError | null;
  /** Running, but silent past `READ_STALL_MS`. */
  stalled: boolean;
}

export interface ChannelListingDTO {
  id: string;
  sku: string;
  externalId: string | null;
  title: string | null;
  imageUrl: string | null;
  status: ListingStatus | null;
  pricePaise: number | null;
  quantity: number | null;
  parentSku: string | null;
  parentTitle: string | null;
  variationAxis: string | null;
  product: { id: string; name: string; sku: string | null; archived: boolean } | null;
  linkSource: LinkSource | null;
  unlinkedByOwner: boolean;
  /** The owner chose not to sell it on Bhendi Bazaar (product-merge Q9). */
  leftOff: boolean;
  /** Parked until a product type exists (marketplace-facts Q6): the marketplace's type, for the message to the admin. */
  waitingForType: { marketplaceType: string } | null;
  gone: boolean;
  /** A hint on an unsettled row (product-merge D3): the same SKU elsewhere, or a similar product. */
  suggestion: ListingSuggestionDTO | null;
  /** Photos being copied from this listing onto its product (product-merge D6). */
  photos: { total: number; done: number; failed: number } | null;
  /** What the marketplace says stops or limits it, from the daily look (marketplace-publish Q23); null when clean. */
  problems: { suppressed: boolean; first: string; count: number } | null;
}

export const SUGGESTION_KIND = { SAME_SKU: "same_sku", SIMILAR_NAME: "similar_name" } as const;
export type SuggestionKind = (typeof SUGGESTION_KIND)[keyof typeof SUGGESTION_KIND];

export interface ListingSuggestionDTO {
  kind: SuggestionKind;
  /** The other marketplace's label for a same-SKU listing, or the similar product's name. */
  text: string;
}

/** A listing beside the product it is (or was) linked to, for the details panel (channel-import Q17). */
export interface ChannelListingDetailDTO {
  listing: ChannelListingDTO;
  /** The linked product's own values; null when not linked. */
  product: {
    id: string;
    name: string;
    sku: string | null;
    pricePaise: number;
    imageUrl: string | null;
    stock: number;
    archived: boolean;
  } | null;
  /** For a listing the owner unlinked: the product its SKU names, which Link back restores. */
  linkBackTo: { id: string; name: string } | null;
}

/** One marketplace's listings for the Listings page. */
export interface ChannelListingsPageDTO {
  channel: ListingSource;
  label: string;
  connected: boolean;
  read: ChannelReadDTO;
  /** `notLinked` is the to-do: unsettled and not left off. */
  counts: { linked: number; notLinked: number; leftOff: number; problems: number };
  showingLeftOff: boolean;
  /** Only the linked listings the marketplace complains of (marketplace-publish Q23). */
  showingProblems: boolean;
  listings: ChannelListingDTO[];
  hasMore: boolean;
  /** Each variation group on the page, across tabs: what its header offers (family-merge D6). */
  groups: Record<string, ListingGroupDTO>;
  /** No family has been made from this marketplace yet: the first group explains itself (Q22). */
  firstFamily: boolean;
  /** Listings that look like one item, where the marketplace does not group them (family-merge Q5). */
  sameItem: Array<{ listingIds: string[]; titles: string[] }>;
  /** WhatsApp only: where the settle is, and once handed over what WhatsApp took and refused (whatsapp-catalogue-import D4). */
  settle: { state: SettleState | null; sent: number; refused: number } | null;
}

export const GROUP_STATE = { SETTLE: "settle", MAKE: "make", ADD: "add", FAMILY: "family" } as const;
export type GroupState = (typeof GROUP_STATE)[keyof typeof GROUP_STATE];

export interface ListingGroupDTO {
  state: GroupState;
  /** Every member's listing id, for the family page. */
  listingIds: string[];
  total: number;
  settled: number;
  family: { id: string; name: string; productId: string } | null;
  /** Members outside the family, when it exists. */
  outside: number;
}

/** One connected marketplace on a product's "On marketplaces" block (channel-import R11). */
export interface ProductMarketplaceLinkDTO {
  channel: MarketplaceChannel;
  label: string;
  needsReconnect: boolean;
  /** The listing linked to this product there, or null: "Not linked". */
  listing: {
    id: string;
    externalId: string | null;
    status: ListingStatus | null;
    pricePaise: number | null;
    quantity: number | null;
    gone: boolean;
    linkSource: LinkSource | null;
    /** Photos being copied from this listing onto the product (product-merge D6). */
    photos: { total: number; done: number; failed: number } | null;
    /** Stock sync for this listing (inventory-sync ux.md "Product and Marketplace orders"); null when sync is off. */
    stock: { sent: number | null; sentAt: string | null; heldByMarketplace: boolean; oversold: { orderId: string } | null } | null;
  } | null;
}

/** One listing as the Settle page shows it, read live from its marketplace (product-merge D1, D2). */
export interface SettleSideDTO {
  listingId: string;
  channel: ListingSource;
  label: string;
  sku: string;
  externalId: string | null;
  status: ListingStatus | null;
  /** Live there and still listed: a new product made from it goes on sale (Q12). */
  live: boolean;
  pricePaise: number | null;
  quantity: number | null;
  title: string | null;
  description: string | null;
  /** Hotlinked for display; the copy re-reads them on the server (D6). */
  photoUrls: string[];
  /** The live read failed; the row's stored values stand in. */
  readFailed: boolean;
}

/** Everything the Settle page needs (product-merge ux.md "Settle page"). */
export interface SettleDetailDTO {
  mode: "new" | "match";
  primary: SettleSideDTO;
  /** The same item on the shop's other marketplace (Q4): by SKU, kept on; by name, off. */
  pair: { side: SettleSideDTO; reason: SuggestionKind } | null;
  product: {
    id: string;
    name: string;
    sku: string | null;
    description: string;
    pricePaise: number;
    photoUrls: string[];
    archived: boolean;
    stock: Array<{ locationId: string; quantity: number }>;
  } | null;
  locations: Array<{ id: string; name: string }>;
  defaultCategoryId: string | null;
  /** The type question a new product starts with, when the marketplace names its type (marketplace-facts D9). */
  type: SettleTypeDTO | null;
  /** The listing is one of a variation group: settle them all as one family instead (family-merge Q22). */
  group: { listingIds: string[]; total: number; axis: string | null; name: string } | null;
  /** Amazon's facts per type, to fill and answer before saving (marketplace-facts Q35). */
  facts: SettleFactsDTO | null;
  /** When the inbox was last read: the "As Amazon reported 3 days ago" line. */
  readFinishedAt: string | null;
}

/** A settle as the channels domain takes it, after the route has parsed it (product-merge D4, D10). */
export interface SettleInput {
  listingIds: string[];
  productId?: string;
  name?: string;
  description?: string;
  photosFrom?: string;
  uploadedPhoto?: string;
  sku?: string;
  pricePaise?: number;
  categoryId?: string;
  stock: Array<{ locationId: string; quantity: number; seenQuantity?: number }>;
  onSale?: boolean;
  /** The owner's answers to the primary listing's unclear facts, fact → our answer's key (marketplace-facts Q35). */
  answers?: Record<string, string>;
}

export interface SettleResultDTO {
  productId: string;
  productName: string;
  archived: boolean;
  mode: "new" | "match";
}

/** A product the match picker offers (product-merge ux.md "Match picker"). */
export interface SettlePickerProductDTO {
  id: string;
  name: string;
  sku: string | null;
  pricePaise: number;
  imageUrl: string | null;
  archived: boolean;
  /** Already linked to another listing on this marketplace (Q22). */
  linkedHere: boolean;
}

/** Why a marketplace's published types could not be read for the platform (setup-requests Q14). */
export const TYPES_UNAVAILABLE = { NOT_CONNECTED: "not_connected", UNREACHABLE: "unreachable" } as const;
export type TypesUnavailable = (typeof TYPES_UNAVAILABLE)[keyof typeof TYPES_UNAVAILABLE];
