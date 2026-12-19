import type { SuggestionField, SuggestionFill } from "@server/catalog/suggestion-marks.types";

import type { ListingQuestion } from "./listing-questions.types";

/**
 * Why an ask was not made, as the device words it (ai-listing-assist D9, D12, D16; ux.md W1 Refused and Terminal error).
 * The first five are recorded on the ask (`refusedFor`), so M9 can read the shops at each limit.
 */
export const ASSIST_REFUSAL = {
  /** The shop's new-product count for the IST day. */
  SHOP_DAY: "SHOP_DAY",
  /** The shop's new-product count for the IST month. */
  SHOP_MONTH: "SHOP_MONTH",
  /** The shop's own money for the IST month. */
  SHOP_MONEY: "SHOP_MONEY",
  /** Every shop's writing money for the IST month. */
  LISTING_MONTH: "LISTING_MONTH",
  /** Writing and image enhancement together for the IST month. */
  CEILING: "CEILING",
  /** The platform's AI listing switch. */
  PLATFORM_OFF: "PLATFORM_OFF",
  /** This shop's AI listing switch (the admin twins reach the service without `withOrg`'s check). */
  FEATURE_OFF: "FEATURE_OFF",
} as const;
export type AssistRefusal = (typeof ASSIST_REFUSAL)[keyof typeof ASSIST_REFUSAL];

/** The refusals the ask row records: the ones decided under the lock. */
export const LEDGERED_REFUSALS: readonly AssistRefusal[] = [
  ASSIST_REFUSAL.SHOP_DAY,
  ASSIST_REFUSAL.SHOP_MONTH,
  ASSIST_REFUSAL.SHOP_MONEY,
  ASSIST_REFUSAL.LISTING_MONTH,
  ASSIST_REFUSAL.CEILING,
  ASSIST_REFUSAL.PLATFORM_OFF,
];

/** A request that cannot be answered for another reason; `details[0].message` carries the code, as for a refusal. */
export const ASSIST_PROBLEM = {
  /** The product holds no photograph to write from (ux.md W1 Empty). */
  NO_PHOTO: "NO_PHOTO",
  /** The ask id belongs to another product or shop. */
  ASK_NOT_THIS_PRODUCT: "ASK_NOT_THIS_PRODUCT",
  /** The same ask id is still being answered; the device waits for its own call rather than starting another. */
  ASK_IN_PROGRESS: "ASK_IN_PROGRESS",
} as const;

/** The envelope detail path a reason code travels under. */
export const ASSIST_REASON_PATH = "reason";

/** How an ask ended, in words the device maps to W2 and W3. */
export const SUGGESTION_STATUS = {
  /** A reply with at least one usable field. */
  WRITTEN: "written",
  /** Every field of the reply failed our checks (W3 Empty). */
  NOTHING_USABLE: "nothing_usable",
  /** Slow, down, cut short or unreadable: the form is as the org left it (W2 Retryable error). */
  UNAVAILABLE: "unavailable",
  /** The provider refused a photo (W2 Terminal error); no other model is tried. */
  PHOTO_REFUSED: "photo_refused",
  /** A photo it read was removed meanwhile, so the reply is not used (Q34). */
  PHOTOS_CHANGED: "photos_changed",
} as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUS)[keyof typeof SUGGESTION_STATUS];

/** What is left of the shop's limits, and whether a tap would be refused now (W1's count line, R10, R11). */
export interface AssistUsageDTO {
  /** New products counted today and this month, in Indian time. */
  today: number;
  thisMonth: number;
  dailyLimit: number;
  monthlyLimit: number;
  dayLeft: number;
  monthLeft: number;
  /** The smaller of the two. */
  left: number;
  limitedBy: "day" | "month";
  /** Shown only at five or fewer left (Q23). */
  showCount: boolean;
  /** Set when the next new product would be refused: the money limits, the ceiling or a switch (R11). */
  standing: { reason: AssistRefusal; until: string | null } | null;
}

/** `POST .../suggest`: the full suggestion as offers, what the server applied, and what the form still needs (D16.6). */
export interface SuggestionResultDTO {
  askId: string;
  status: SuggestionStatus;
  /** The ledger row the offers come from; null when no reply settled. */
  writingId: string | null;
  offers: SuggestionFill;
  /** The fields the server filled on a draft (empty on a product on sale, where only Save reaches buyers: Q9, Q30). */
  applied: SuggestionField[];
  /** Fields of the reply that failed our checks. */
  dropped: SuggestionField[];
  contactStripped: boolean;
  /** The product is on sale, so nothing was applied. */
  onSale: boolean;
  photosUsed: number;
  /** Unrefused asks on this product, this one included: the fourth counts as another product (Q21). */
  askedOnProduct: number;
  /** The first three of readiness's questions, and how many there are (W4). */
  questions: ListingQuestion[];
  questionsTotal: number;
  usage: AssistUsageDTO;
  /** True when a seen ask id answered from what was stored: nothing was counted or charged again (Q36). */
  replayed: boolean;
}
