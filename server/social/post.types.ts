/** A shop's post and its destinations (social-selling/post-composer D1). */

export const POST_STATE = {
  DRAFT: "DRAFT",
  SCHEDULED: "SCHEDULED",
  SAVED: "SAVED",
  PUBLISHING: "PUBLISHING",
  DONE: "DONE",
  CANCELLED: "CANCELLED",
} as const;
export type PostState = (typeof POST_STATE)[keyof typeof POST_STATE];

export const POST_DESTINATION_KIND = {
  IG_FEED: "IG_FEED",
  IG_STORY: "IG_STORY",
  WA_STATUS: "WA_STATUS",
} as const;
export type PostDestinationKind = (typeof POST_DESTINATION_KIND)[keyof typeof POST_DESTINATION_KIND];
export const POST_DESTINATION_KINDS = Object.values(POST_DESTINATION_KIND) as [PostDestinationKind, ...PostDestinationKind[]];

/**
 * A destination's own state, the claimed row of A-D8: DRAFT until scheduled, then WAITING (its platform
 * is not connected, Q13) or QUEUED; the due job claims it (CLAIMED) and the plug's answer settles it.
 */
export const POST_DESTINATION_STATE = {
  DRAFT: "DRAFT",
  WAITING: "WAITING",
  QUEUED: "QUEUED",
  CLAIMED: "CLAIMED",
  PUBLISHED: "PUBLISHED",
  /** A Status handed to the shop to post by hand (whatsapp-status-kit D1). */
  READY: "READY",
  /** A Status the shop marked as not posted (whatsapp-status-kit D4). */
  SKIPPED: "SKIPPED",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
  /** Its caption states a price its product no longer has: held for the shop (D6, ai-images Q47). */
  HELD_PRICE: "HELD_PRICE",
  /** Its due job ran more than 6 hours late (the worker was down): held for the shop (D8). */
  LATE: "LATE",
} as const;
export type PostDestinationState = (typeof POST_DESTINATION_STATE)[keyof typeof POST_DESTINATION_STATE];

/** What a post is, derived from its media and never stored (D1, spec R2): a mix is no shape at all. */
export const POST_SHAPE = {
  IMAGE: "IMAGE",
  CAROUSEL: "CAROUSEL",
  REEL: "REEL",
  MIXED: "MIXED",
} as const;
export type PostShape = (typeof POST_SHAPE)[keyof typeof POST_SHAPE];

/** Instagram's caption limits, counted as typed (Q4); a story carries no caption. */
export const POST_CAPTION_MAX = 2_200;
export const POST_HASHTAGS_MAX = 30;
/** Now, or any minute up to 60 days ahead (Q5). */
export const POST_SCHEDULE_DAYS_MAX = 60;
/** One try and three retries for a temporary failure, over about 30 minutes (R8, A-D8). */
export const POST_PUBLISH_ATTEMPTS_MAX = 4;
/**
 * A claim older than this belongs to a run that died between claim and answer, and is taken again: past
 * the longest a plug works on one destination (Instagram polls its container up to 5 minutes).
 */
export const POST_CLAIM_LEASE_MS = 15 * 60_000;

/** A post due more than this long ago is held for the shop instead of going out (D8), as campaigns do. */
export const POST_LATE_AFTER_MS = 6 * 60 * 60_000;
/**
 * The sweep (Q17) asks again for a post this long past its time whose job never started, and for a destination
 * QUEUED this long untouched: past the publish-within-two-minutes promise and past the retries' half hour.
 */
export const POST_SWEEP_GRACE_MS = 10 * 60_000;
export const POST_RETRY_WINDOW_MS = 45 * 60_000;
/** The sweep that follows each post's time, so a lost due job is asked again within minutes (Q17). */
export const POST_SWEEP_AFTER_SECONDS = 15 * 60;

/** States the shop releases with Post now or a time (D5, D6, D8). */
export const RELEASABLE_STATES: readonly PostDestinationState[] = [
  POST_DESTINATION_STATE.WAITING,
  POST_DESTINATION_STATE.HELD_PRICE,
  POST_DESTINATION_STATE.LATE,
];
/**
 * A failed destination's Publish now (spec A3, decisions Q22): one more try through the same release, on a post
 * whose other places keep what they did.
 */
export const REPUBLISHABLE_STATES: readonly PostDestinationState[] = [POST_DESTINATION_STATE.FAILED];
/** Destinations released in one call (the Saved tab's SelectionBar). */
export const POST_RELEASE_MAX = 50;

/** A Status still Ready this long after its time reads "Not posted", still shareable (whatsapp-status-kit R6, Q4). */
export const STATUS_MISSED_AFTER_MS = 24 * 60 * 60_000;

/** What each picked library item is, for the shape (R2): a linked video or anything else is OTHER. */
export const POST_MEDIA_KIND = {
  IMAGE: "IMAGE",
  VIDEO: "VIDEO",
  OTHER: "OTHER",
} as const;
export type PostMediaKind = (typeof POST_MEDIA_KIND)[keyof typeof POST_MEDIA_KIND];

/** Pictures in a carousel, and products a post is about (spec R2, R6). */
export const POST_MEDIA_MAX = 10;
export const POST_PRODUCTS_MAX = 10;
/**
 * A storage bound only: over Instagram's 2,200 a draft still saves and the field says so (spec R4);
 * schedule is what refuses.
 */
export const POST_CAPTION_STORED_MAX = 10_000;

/** A post as the composer edits it; `version` is what the next save must carry (D3). */
export interface PostDraftDTO {
  id: string;
  version: number;
  state: PostState;
  caption: string;
  mediaIds: string[];
  productIds: string[];
  destinations: PostDestinationKind[];
  /** Each destination's plug fields as stored (instagram-publishing D5); `{}` for one never opened. */
  fields: Partial<Record<PostDestinationKind, unknown>>;
  scheduledAt: string | null;
  /** "Draft saved · 4 min ago" (ux.md). */
  updatedAt: string;
}

/** Home's posts figure (social-home D1). */
export interface PostWeekDTO {
  published: number;
  nextDueAt: string | null;
}

/** Posts waiting for a place's connection (D5): `offered` once it connected, so the shop now chooses (Q13). */
export interface PostWaitingDTO {
  kind: PostDestinationKind;
  posts: number;
  offered: number;
}

/** What a release did: posts released, and posts left as they were (changed meanwhile, or not the shop's). */
export interface PostReleaseResultDTO {
  released: string[];
  skipped: string[];
}

/** One destination as the Posts page and the post detail show it (R8). */
export interface PostDestinationDTO {
  id: string;
  kind: PostDestinationKind;
  state: PostDestinationState;
  permalink: string | null;
  errorCode: string | null;
  errorText: string | null;
  /** Tries so far: a QUEUED destination with tries is Retrying (ux.md). */
  attempts: number;
  publishedAt: string | null;
}

/** A post's Status as the shop's commands answer it (whatsapp-status-kit D4). */
export interface StatusHandoffStateDTO {
  postId: string;
  state: PostDestinationState;
  /** Ready a day past its time: "Not posted · was due <time>" (R6), derived on read. */
  missed: boolean;
  dueAt: string | null;
}

/** The rendition surface a Status picture is made at, and read back by the handoff page (D2, Q11). */
export const STATUS_SURFACE = "whatsappStatus" as const;

/** What a Status hands WhatsApp: a 9:16 picture, or a video as stored (whatsapp-status-kit D2). */
export const STATUS_FILE_KIND = { PICTURE: "picture", VIDEO: "video" } as const;
export type StatusFileKind = (typeof STATUS_FILE_KIND)[keyof typeof STATUS_FILE_KIND];

/** A Status still on its way to Ready: opened early, the handoff says it isn't ready yet. */
export const STATUS_NOT_DUE_STATES: readonly PostDestinationState[] = [
  POST_DESTINATION_STATE.WAITING,
  POST_DESTINATION_STATE.QUEUED,
  POST_DESTINATION_STATE.CLAIMED,
];

/** One file of a Status: `assetId` is the library item to download (the picture's 9:16 rendition, or the video). */
export interface StatusFileDTO {
  assetId: string;
  kind: StatusFileKind;
  /** A picture's own rendition, or a video's poster frame; null for a video with no poster yet. */
  previewUrl: string | null;
}

/** The Status handoff page (whatsapp-status-kit D3); files only while it is Ready. */
export interface StatusHandoffDTO {
  status: StatusHandoffStateDTO;
  caption: string;
  files: StatusFileDTO[];
  /** Every Status of the shop still Ready, earliest due first: the "1 of n" stepper (journey 2). */
  readyPostIds: string[];
}

/** A picked library item as the composer and the Posts page show it; `missing` once it left the library (D7). */
export interface PostMediaDTO {
  id: string;
  kind: PostMediaKind;
  /** The picture, or a video's poster; null for a video with no poster yet, or a missing item. */
  src: string | null;
  missing: boolean;
  /** An AI-made picture, so the composer shows Instagram's disclosure note (instagram-publishing R8, Q10). */
  aiMade: boolean;
}

/** The post detail and the composer's edit (ux.md "A destination on the post detail"). */
export interface PostDetailDTO {
  post: PostDraftDTO;
  destinations: PostDestinationDTO[];
  media: PostMediaDTO[];
  products: Array<{ id: string; name: string }>;
  /** "Cancelled by Farida · 27 Nov" (Q18). */
  cancelledBy: string | null;
}

/** How much of a caption's first line a comment thread's post header shows (inbox-core Q29). */
export const POST_EXCERPT_MAX = 120;

/** One of the shop's posts as a comment thread shows it on top (inbox-core Q29), found by the platform's id. */
export interface PlatformPostDTO {
  postId: string;
  /** The first picture still in the library (a video's poster), as stored; null when none is. */
  picture: string | null;
  /** The caption's first line, cut at `POST_EXCERPT_MAX`. */
  excerpt: string;
  /** When this place went out, ISO; null when it was never marked. */
  publishedAt: string | null;
  /** The post on the platform; null when the platform gave none. */
  permalink: string | null;
}

/** What the composer needs to know of the shop: each place connected or not (Q13), and its last post's places (ux.md First use). */
export interface PostComposerContextDTO {
  connected: Record<PostDestinationKind, boolean>;
  lastDestinations: PostDestinationKind[];
}

export const POST_TAB = {
  SAVED: "saved",
  SCHEDULED: "scheduled",
  PUBLISHED: "published",
  FAILED: "failed",
  DRAFTS: "drafts",
  CANCELLED: "cancelled",
} as const;
export type PostTab = (typeof POST_TAB)[keyof typeof POST_TAB];
export const POST_TABS = Object.values(POST_TAB) as [PostTab, ...PostTab[]];
export const POST_LIST_PAGE_SIZE = 20;

/** A row of the Posts page (D9): the worst destination is the line, "1 of 2 failed" (R8). */
export interface PostListRowDTO {
  id: string;
  state: PostState;
  captionLine: string;
  firstMediaId: string | null;
  mediaCount: number;
  /** When it goes or went (UTC ISO); null for a draft or a Saved post with no time. */
  scheduledAt: string | null;
  /** Published only: the IST Monday ("2026-11-23") of its week, for "This week", "Last week" (ux.md). */
  week: string | null;
  destinations: PostDestinationDTO[];
  worst: PostDestinationState | null;
  failed: number;
}

export interface PostListPageDTO {
  rows: PostListRowDTO[];
  nextCursor: string | null;
}

export type PostTabCounts = Record<PostTab, number>;

export const POST_COPY = {
  notFound: "Post not found",
  stale: "This draft was changed on another screen. Showing the latest.",
  notEditable: "This post has started publishing and can't be changed now.",
  mediaNotInLibrary: "This picture was deleted from your library. Pick another.",
  productNotYours: "A product isn't in your shop. Pick another.",
  notCancellable: "This post isn't scheduled, so there's nothing to cancel.",
  noPicture: "Pick at least one picture.",
  noDestination: "Pick where to post.",
  captionTooLong: "Captions can be up to 2,200 characters.",
  tooManyHashtags: "Up to 30 hashtags.",
  timeInPast: "Pick a time in the future.",
  timeTooFar: "You can schedule up to 60 days ahead.",
  mixedMedia: "A carousel takes pictures only. Remove the video or pick it alone for a reel.",
  notPostable: "This can't be posted here. Pick an uploaded picture or video.",
  placeUnavailable: "Posting here isn't available yet. Pick another place.",
  publishCrashed: "Something went wrong while posting. Trying again.",
  mediaMissing: "A picture in this post was deleted from your library.",
  statusNotReady: "This Status isn't waiting to be posted.",
  notConnected: "Connect its account first, then post it.",
  notReleasable: "This post isn't waiting for you anymore.",
} as const;
