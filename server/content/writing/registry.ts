import type { PerTokenRule } from "@server/content/writing/pricing";
import {
  MEDIA_RESOLUTION,
  WRITING_PURPOSE,
  WRITING_TIER,
  type MediaResolution,
  type WritingPurpose,
  type WritingTier,
} from "@server/content/writing/writing.types";

/**
 * Every text model the platform may call, as data (ai-listing-assist trd D4; ADR-0089). Adding a
 * model is adding an entry; every price carries the page it was read from and the date.
 */

export const WRITING_ADAPTER = { GEMINI: "gemini" } as const;
export type WritingAdapterKey = (typeof WRITING_ADAPTER)[keyof typeof WRITING_ADAPTER];

export interface WritingModel {
  /** Ours, stable, stored on every `Writing` row. */
  id: string;
  adapter: WritingAdapterKey;
  /** The provider's own name for it, used only by its adapter. */
  path: string;
  price: PerTokenRule;
  /** The tiers it is offered in; a purpose's tier must be one of them. */
  tiers: readonly WritingTier[];
}

const PRICING_PAGE = "aistudio.google.com/docs/pricing";

export const WRITING_MODELS: readonly WritingModel[] = [
  {
    id: "gemini-3.8-flash",
    adapter: WRITING_ADAPTER.GEMINI,
    path: "gemini-3.8-flash",
    tiers: [WRITING_TIER.STANDARD],
    price: {
      kind: "perToken",
      // The page names dates, not times; midnight UTC is the earlier reading of each, so a call
      // that night is priced high rather than low.
      rows: [
        { from: "2026-12-01T00:00:00Z", inputPerMillion: 750_000, outputPerMillion: 3_750_000, source: `${PRICING_PAGE}, read 2026-12-15` },
        { from: "2027-01-01T00:00:00Z", inputPerMillion: 1_500_000, outputPerMillion: 7_500_000, source: `${PRICING_PAGE}, read 2026-12-15` },
      ],
    },
  },
  {
    // An availability fallback only, and off unless a setting names it (trd D4).
    id: "gemini-3.5-flash-lite",
    adapter: WRITING_ADAPTER.GEMINI,
    path: "gemini-3.5-flash-lite",
    tiers: [WRITING_TIER.STANDARD],
    price: {
      kind: "perToken",
      rows: [{ from: "2026-12-01T00:00:00Z", inputPerMillion: 300_000, outputPerMillion: 2_500_000, source: `${PRICING_PAGE}, read 2026-12-13` }],
    },
  },
];

/** What each purpose needs of a call (trd D1). */
export interface PurposeSpec {
  tier: WritingTier;
  /** Thinking and answer together, if `maxOutputTokens` caps both: unverified (INTEGRATIONS). */
  maxOutputTokens: number;
  mediaResolution: MediaResolution;
  /** A photo's input tokens at that resolution, as a ceiling for the reservation. */
  tokensPerPhoto: number;
  /** The most photos one call sends. */
  maxPhotos: number;
}

export const PURPOSES: Record<WritingPurpose, PurposeSpec> = {
  [WRITING_PURPOSE.LISTING_SUGGEST]: {
    tier: WRITING_TIER.STANDARD,
    maxOutputTokens: 3_072,
    mediaResolution: MEDIA_RESOLUTION.MEDIUM,
    // countTokens measured 529 at medium on 2026-12-15 (INTEGRATIONS); the TRD's 560 is kept as the ceiling.
    tokensPerPhoto: 560,
    maxPhotos: 10,
  },
};

/** Each purpose's coded model order; `WRITING_MODEL_<PURPOSE>` in `content/ai-settings.ts` replaces it (trd D10). */
export const DEFAULT_WRITING_MODELS: Record<WritingPurpose, readonly string[]> = {
  [WRITING_PURPOSE.LISTING_SUGGEST]: ["gemini-3.8-flash"],
};

export function writingModelById(id: string): WritingModel | undefined {
  return WRITING_MODELS.find((model) => model.id === id);
}
