/**
 * The writing port (ai-listing-assist trd D1; ADR-0089): everything a caller says to a text model and
 * hears back, in our own words. No provider's field name appears here, and a caller never names a
 * model or a provider — it names a purpose.
 */

/** What a piece of writing is for. Later parts add their own purposes in their own units. */
export const WRITING_PURPOSE = {
  /** One product's name, description, key features and category, from its photos and notes. */
  LISTING_SUGGEST: "listing_suggest",
} as const;
export type WritingPurpose = (typeof WRITING_PURPOSE)[keyof typeof WRITING_PURPOSE];

/** The provider's service tier, which sets the price and the latency (Flex arrives with bulk). */
export const WRITING_TIER = { STANDARD: "standard" } as const;
export type WritingTier = (typeof WRITING_TIER)[keyof typeof WRITING_TIER];

/** How finely a photo is read; billing follows this, not the pixels (programme Q32). */
export const MEDIA_RESOLUTION = { MEDIUM: "medium" } as const;
export type MediaResolution = (typeof MEDIA_RESOLUTION)[keyof typeof MEDIA_RESOLUTION];

/**
 * How a call can end without a reply, classified by the adapter (trd D3). Only UNAVAILABLE moves to
 * the next model; a refusal is never routed around (ADR-0076 D4).
 */
export const WRITING_FAILURE = {
  /** Network, 5xx, rate limit, no credentials: another model may answer. */
  UNAVAILABLE: "UNAVAILABLE",
  /** The provider's safety check refused the prompt or the answer. */
  REFUSED: "REFUSED",
  /** An answer came back that is not the purpose's reply, or ran out of tokens. */
  BAD_OUTPUT: "BAD_OUTPUT",
  /** Sent, then stopped waiting (timeout or abort): may have been billed, so never passed on (trd D8). */
  UNCERTAIN: "UNCERTAIN",
} as const;
export type WritingFailureKind = (typeof WRITING_FAILURE)[keyof typeof WRITING_FAILURE];

/** A classified failure. `detail` is for the log, never for a person. */
export class WritingFailure extends Error {
  constructor(
    readonly kind: WritingFailureKind,
    readonly detail: string,
    /** What the provider reported it billed, when it answered at all (a refusal, a reply cut short). */
    readonly usage: WritingUsage | null = null,
  ) {
    super(`${kind}: ${detail}`);
    this.name = "WritingFailure";
  }
}

/** A photo as it is sent: already read through catalog's surface, chosen by the server. */
export interface WritingImage {
  bytes: Buffer;
  mimeType: string;
}

/** Token counts a provider reports; thinking is billed as output (INTEGRATIONS). */
export interface WritingUsage {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
}

/** The shop's own text, which only ever reaches a model inside its labelled data part (trd D7). */
export interface ListingSuggestInput {
  notes: string;
  /** Leaf categories as the prompt lists them and the parser checks them. */
  categories: ReadonlyArray<{ id: string; path: string }>;
}

/** What a caller asks for (trd D1). */
export interface WritingRequest {
  purpose: WritingPurpose;
  orgId: string;
  /** Opaque to content (`product:<id>`); no foreign key (ADR-0089 D3). */
  subjectKey: string;
  /** Numbered by server code, never by a request (trd D12). */
  attempt: number;
  input: ListingSuggestInput;
  /** Library images the server chose for this subject; never named by a request (Q35). */
  imageAssetIds: string[];
}

/** The parsed, stripped `LISTING_SUGGEST` reply; a field absent here was dropped (trd D6). */
export interface ListingSuggestion {
  name?: string;
  description?: string;
  keyFeatures?: string[];
  categoryId?: string;
}

export const LISTING_SUGGEST_FIELDS = ["name", "description", "keyFeatures", "categoryId"] as const;
export type ListingSuggestField = (typeof LISTING_SUGGEST_FIELDS)[number];

/** What a settled call gives back. */
export interface WritingResult {
  writingId: string;
  reply: ListingSuggestion;
  droppedFields: ListingSuggestField[];
  contactStripped: boolean;
  costPaise: number;
  /** True when the row was already settled and nothing was called (trd D2). */
  replayed: boolean;
}
