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
  /** The Flex tier's price rows, where it offers Flex: half of each standard row (bulk-photo-drop Q4). */
  flexPrice?: PerTokenRule;
}

/** What a call at `tier` is billed by; a model without that tier's rows is never chosen for it. */
export function priceFor(model: WritingModel, tier: WritingTier): PerTokenRule {
  if (tier === WRITING_TIER.FLEX) {
    if (!model.flexPrice) throw new Error(`${model.id} has no Flex price`);
    return model.flexPrice;
  }
  return model.price;
}

const PRICING_PAGE = "aistudio.google.com/docs/pricing";

export const WRITING_MODELS: readonly WritingModel[] = [
  {
    id: "gemini-3.8-flash",
    adapter: WRITING_ADAPTER.GEMINI,
    path: "gemini-3.8-flash",
    tiers: [WRITING_TIER.STANDARD, WRITING_TIER.FLEX],
    flexPrice: {
      kind: "perToken",
      rows: [
        { from: "2026-12-01T00:00:00Z", inputPerMillion: 375_000, outputPerMillion: 1_875_000, source: `${PRICING_PAGE} (Flex, half of Standard), read 2026-12-13` },
        { from: "2027-01-01T00:00:00Z", inputPerMillion: 750_000, outputPerMillion: 3_750_000, source: `${PRICING_PAGE} (Flex, half of Standard), read 2026-12-13` },
      ],
    },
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
  /** How long a call at each tier is waited for; the port's own limit when absent (bulk-photo-drop D3: Flex's target is minutes). */
  timeoutMs?: Partial<Record<WritingTier, number>>;
  /** Each photo is introduced by its number in the call, so a reply can name them. */
  numberedPhotos?: boolean;
  /** False when the reply goes back only to the shop's own box, so contact details are marked and not removed (voice-input D4, Q13). Absent means stripped. */
  stripContacts?: false;
  /** The ceiling of a recording's input tokens, added to the call's worst case (voice-input trd, First check). */
  maxAudioTokens?: number;
  /** True when the caller reserved the row before the call and a lease, not the reservation, says who calls (voice-input D4). */
  reservedAtCreate?: true;
  /** The ceiling of a video's input tokens (frames and sound), added to the call's worst case (video-input trd, First check). */
  maxVideoTokens?: number;
  /** True when the caller names the call's idempotency key (listing-chat D4: a device's ask id), instead of it being hashed from the input. */
  keyedByCaller?: true;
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
  // bulk-photo-drop D3: one call over every photo of a batch, at the half-price tier; three minutes is the wait before the standard tier.
  [WRITING_PURPOSE.BULK_GROUP]: {
    tier: WRITING_TIER.FLEX,
    maxOutputTokens: 6_144,
    mediaResolution: MEDIA_RESOLUTION.MEDIUM,
    tokensPerPhoto: 560,
    maxPhotos: 50,
    timeoutMs: { [WRITING_TIER.FLEX]: 180_000, [WRITING_TIER.STANDARD]: 60_000 },
    numberedPhotos: true,
  },
  // bulk-photo-drop D5: the form's ask in the background, so the half-price tier; the fallback at the standard tier is the caller's.
  [WRITING_PURPOSE.BULK_SUGGEST]: {
    tier: WRITING_TIER.FLEX,
    maxOutputTokens: 3_072,
    mediaResolution: MEDIA_RESOLUTION.MEDIUM,
    tokensPerPhoto: 560,
    maxPhotos: 10,
    timeoutMs: { [WRITING_TIER.FLEX]: 180_000, [WRITING_TIER.STANDARD]: 60_000 },
  },
  // bulk-photo-drop D7: the shop waits for it, so the standard tier; one short text and a closed list in, no photo.
  [WRITING_PURPOSE.ANSWER_READ]: {
    tier: WRITING_TIER.STANDARD,
    maxOutputTokens: 256,
    mediaResolution: MEDIA_RESOLUTION.MEDIUM,
    tokensPerPhoto: 0,
    maxPhotos: 0,
  },
  // voice-input D4: the shop waits at the box, so the standard tier; one recording of at most two minutes in, no photo. The wait is
  // longer than a text call's because the audio is read, and the reply is capped as the reservation assumed (U1's worst case).
  [WRITING_PURPOSE.VOICE_TRANSCRIBE]: {
    tier: WRITING_TIER.STANDARD,
    maxOutputTokens: 2_048,
    mediaResolution: MEDIA_RESOLUTION.MEDIUM,
    tokensPerPhoto: 0,
    maxPhotos: 0,
    timeoutMs: { [WRITING_TIER.STANDARD]: 60_000 },
    stripContacts: false,
    maxAudioTokens: 3_840,
    reservedAtCreate: true,
  },
  // listing-chat D4: the shop waits for it, so the standard tier; one short message and the open questions in, no photo. A shop's own
  // words are read back and confirmed, so contacts are stripped from what a field would be set to. The caller's ask id is the key.
  [WRITING_PURPOSE.CHAT_READ]: {
    tier: WRITING_TIER.STANDARD,
    maxOutputTokens: 512,
    mediaResolution: MEDIA_RESOLUTION.MEDIUM,
    tokensPerPhoto: 0,
    maxPhotos: 0,
    keyedByCaller: true,
  },
  // video-input D4: read in the background, so the half-price tier, with the standard tier once after it as bulk's calls have (the
  // caller's). One reading copy and at most six of the draft's photos in; 90 s at 70 tokens a frame and 32 a second of sound. Low
  // resolution: a product turned round slowly is not dense text. The words are the shop's own, so marked, not stripped.
  [WRITING_PURPOSE.VIDEO_READ]: {
    tier: WRITING_TIER.FLEX,
    maxOutputTokens: 4_096,
    mediaResolution: MEDIA_RESOLUTION.LOW,
    tokensPerPhoto: 560,
    maxPhotos: 6,
    timeoutMs: { [WRITING_TIER.FLEX]: 180_000, [WRITING_TIER.STANDARD]: 90_000 },
    stripContacts: false,
    maxVideoTokens: 9_180,
    reservedAtCreate: true,
  },
};

/** Each purpose's coded model order; `WRITING_MODEL_<PURPOSE>` in `content/ai-settings.ts` replaces it (trd D10). */
export const DEFAULT_WRITING_MODELS: Record<WritingPurpose, readonly string[]> = {
  [WRITING_PURPOSE.LISTING_SUGGEST]: ["gemini-3.8-flash"],
  [WRITING_PURPOSE.BULK_GROUP]: ["gemini-3.8-flash"],
  [WRITING_PURPOSE.BULK_SUGGEST]: ["gemini-3.8-flash"],
  [WRITING_PURPOSE.ANSWER_READ]: ["gemini-3.8-flash"],
  [WRITING_PURPOSE.VOICE_TRANSCRIBE]: ["gemini-3.8-flash"],
  [WRITING_PURPOSE.CHAT_READ]: ["gemini-3.8-flash"],
  [WRITING_PURPOSE.VIDEO_READ]: ["gemini-3.8-flash"],
};

export function writingModelById(id: string): WritingModel | undefined {
  return WRITING_MODELS.find((model) => model.id === id);
}
