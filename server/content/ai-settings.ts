import { z } from "zod";
import { intSetting, readSettings, switchSetting, type Setting } from "@server/shared/env-settings";
import { DEFAULT_WRITING_MODELS, WRITING_MODELS } from "@server/content/writing/registry";
import { WRITING_PURPOSE, type WritingPurpose } from "@server/content/writing/writing.types";

/**
 * Content's AI settings (ai-listing-assist trd D10; programme Q46): the platform's off switch, the
 * model order per writing purpose, and the spend limits, in paise. Image enhancement's daily cap
 * stays in its `EnhancementSettings` row, edited in admin, until programme Q8 joins the two.
 */

/** ₹10,00,000: a bound that catches a typo in paise, not a business limit. */
const MAX_PAISE = 100_000_000;

/** Comma-separated registry ids, first tried first; any id in `writing/registry.ts` is accepted. */
function modelOrderSetting(fallback: readonly string[]): Setting<readonly string[]> {
  const known = new Set(WRITING_MODELS.map((model) => model.id));
  return {
    schema: z
      .string()
      .transform((value) => value.split(",").map((id) => id.trim()).filter(Boolean))
      .pipe(z.array(z.string().refine((id) => known.has(id))).min(1).refine((ids) => new Set(ids).size === ids.length)),
    fallback,
  };
}

/** `WRITING_MODEL_LISTING_SUGGEST` for `listing_suggest`. */
export const writingModelSettingName = (purpose: WritingPurpose) => `WRITING_MODEL_${purpose.toUpperCase()}`;

const AI_SETTINGS = {
  AI_LISTING_ENABLED: switchSetting(true),
  [writingModelSettingName(WRITING_PURPOSE.LISTING_SUGGEST)]: modelOrderSetting(DEFAULT_WRITING_MODELS[WRITING_PURPOSE.LISTING_SUGGEST]),
  [writingModelSettingName(WRITING_PURPOSE.BULK_GROUP)]: modelOrderSetting(DEFAULT_WRITING_MODELS[WRITING_PURPOSE.BULK_GROUP]),
  [writingModelSettingName(WRITING_PURPOSE.BULK_SUGGEST)]: modelOrderSetting(DEFAULT_WRITING_MODELS[WRITING_PURPOSE.BULK_SUGGEST]),
  [writingModelSettingName(WRITING_PURPOSE.ANSWER_READ)]: modelOrderSetting(DEFAULT_WRITING_MODELS[WRITING_PURPOSE.ANSWER_READ]),
  [writingModelSettingName(WRITING_PURPOSE.VOICE_TRANSCRIBE)]: modelOrderSetting(DEFAULT_WRITING_MODELS[WRITING_PURPOSE.VOICE_TRANSCRIBE]),
  [writingModelSettingName(WRITING_PURPOSE.CHAT_READ)]: modelOrderSetting(DEFAULT_WRITING_MODELS[WRITING_PURPOSE.CHAT_READ]),
  [writingModelSettingName(WRITING_PURPOSE.VIDEO_READ)]: modelOrderSetting(DEFAULT_WRITING_MODELS[WRITING_PURPOSE.VIDEO_READ]),
  LISTING_MONTHLY_PAISE: intSetting(500_000, 0, MAX_PAISE),
  IMAGE_MONTHLY_PAISE: intSetting(500_000, 0, MAX_PAISE),
  AI_CEILING_PAISE: intSetting(1_000_000, 0, MAX_PAISE),
  SHOP_MONTHLY_PAISE: intSetting(75_000, 0, MAX_PAISE),
} as const;

export interface AiSettings {
  aiListingEnabled: boolean;
  writingModels: Record<WritingPurpose, readonly string[]>;
  listingMonthlyPaise: number;
  imageMonthlyPaise: number;
  ceilingPaise: number;
  shopMonthlyPaise: number;
}

/** Read on every call, so a redeploy's variable applies at once; throws on a value out of bounds. */
export function aiSettings(env: Record<string, string | undefined> = process.env): AiSettings {
  const values = readSettings(AI_SETTINGS, env) as Record<string, unknown>;
  return {
    aiListingEnabled: values.AI_LISTING_ENABLED as boolean,
    writingModels: Object.fromEntries(
      Object.values(WRITING_PURPOSE).map((purpose) => [purpose, values[writingModelSettingName(purpose)] as readonly string[]]),
    ) as Record<WritingPurpose, readonly string[]>,
    listingMonthlyPaise: values.LISTING_MONTHLY_PAISE as number,
    imageMonthlyPaise: values.IMAGE_MONTHLY_PAISE as number,
    ceilingPaise: values.AI_CEILING_PAISE as number,
    shopMonthlyPaise: values.SHOP_MONTHLY_PAISE as number,
  };
}
