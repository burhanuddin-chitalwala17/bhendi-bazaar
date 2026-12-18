import { z } from "zod";
import { optionalNumber, rupeeAmount } from "./common.schemas";
import { listingAnswerFields, productMediaSchema, STOCK_MAX, suggestionMarksSchema, teamReasonField } from "./product.schema";
import { ProductFlag } from "@server/catalog/product.flags";
import { MAX_MEDIA_PER_PRODUCT } from "@server/catalog/media";
import { DRAFT_STEPS } from "@server/catalog/product-draft.types";
import { KEY_FEATURE_MAX, KEY_FEATURES_MAX, PRODUCT_DESCRIPTION_MAX, PRODUCT_NAME_MAX } from "@server/catalog/product-text-limits";

/** A refused price, in ux.md's words (R15): the device shows it under the field. */
const PRICE_UNREADABLE = "We couldn't read this price. Type it in rupees, like 899.";
const SALE_ABOVE_PRICE = "The sale price must be below the price.";

/** An emptied box clears the column. */
const emptyIsNull = (value: unknown) => (value === "" || (typeof value === "number" && Number.isNaN(value)) ? null : value);

/**
 * A draft's gallery: it may be empty or lack a cover, because a draft needs no photo until Put on sale
 * (D12). The rules that hold for any gallery still hold; the first photograph becomes the cover when none is chosen.
 */
const draftMediaSchema = z
  .array(productMediaSchema)
  .max(MAX_MEDIA_PER_PRODUCT, `A product can have at most ${MAX_MEDIA_PER_PRODUCT} gallery items`)
  .refine((media) => media.filter((item) => item.isThumbnail).length <= 1, { message: "Choose one photograph as the cover" })
  .refine((media) => media.every((item) => !item.isThumbnail || item.kind === "IMAGE"), { message: "The cover must be a photograph, not a video" })
  .refine((media) => media.every((item) => !item.slot || item.kind === "IMAGE"), { message: "Only a photograph fills a slot; a video is always an extra" })
  .refine(
    (media) => {
      const slots = media.map((item) => item.slot).filter((slot): slot is string => !!slot);
      return new Set(slots).size === slots.length;
    },
    { message: "Each slot holds one photograph" },
  );

/**
 * Every field of `product.schema.ts` optional, with the same limits (listing-drafts D10). `.strict()`: `slug`,
 * `putOnSaleAt`, `madeAsDraft`, `version`, `thumbnail` and every server-owned field of Invariant 4 are refused, not
 * ignored. Create and patch share these fields, so neither whitelists what the other does not.
 */
const draftFields = z
  .object({
    name: z.string().trim().max(PRODUCT_NAME_MAX).optional(),
    description: z.string().trim().max(PRODUCT_DESCRIPTION_MAX).optional(),
    // Rupees as typed; the service converts at its money seam. null clears a price the shop took back.
    price: z.preprocess(emptyIsNull, z.number({ message: PRICE_UNREADABLE }).positive(PRICE_UNREADABLE).pipe(rupeeAmount("Price")).nullable()).optional(),
    salePrice: optionalNumber(rupeeAmount("Sale price")),
    currency: z.string().length(3).optional(),
    categoryId: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().min(1).nullable()).optional(),
    tags: z.array(z.string()).optional(),
    flags: z.array(z.enum(ProductFlag)).optional(),
    media: draftMediaSchema.optional(),
    // null is "not entered": a draft's weight is never a default (A3).
    weight: z.preprocess(emptyIsNull, z.number({ message: "Weight is required" }).positive("Weight must be greater than 0").nullable()).optional(),
    stockLocations: z
      .array(
        z.object({
          orgAddressId: z.string().min(1),
          quantity: z.number().int("Stock must be a whole number").min(0, "Stock cannot be negative").max(STOCK_MAX, "That is more stock than one location can hold — check the number"),
          seenQuantity: z.number().int().min(0).optional(),
        }),
      )
      .refine((rows) => new Set(rows.map((row) => row.orgAddressId)).size === rows.length, { message: "Each location may appear only once" })
      .optional(),
    sku: z.string().trim().max(64).optional(),
    mrp: z.preprocess(emptyIsNull, rupeeAmount("MRP").nullable()).optional(),
    barcode: z
      .string()
      .trim()
      .refine((value) => value === "" || /^\d{8,14}$/.test(value), "A barcode is 8 to 14 digits")
      .optional(),
    keyFeatures: z
      .array(z.string().trim().min(1, "Write the point, or remove it").max(KEY_FEATURE_MAX, `Keep each point to ${KEY_FEATURE_MAX} characters`))
      .max(KEY_FEATURES_MAX, "Up to five points")
      .optional(),
    lowStockThreshold: optionalNumber(z.number().int("Low stock threshold must be a whole number").min(0)),
    ...listingAnswerFields,
    draftStep: z.enum(DRAFT_STEPS).optional(),
    // "Use this" marks a field the server did not fill (ai-listing-assist D15); a mark with no field written beside it is dropped.
    suggestionMarks: suggestionMarksSchema.optional(),
    // The device's own count, capped per call so a wrong clock cannot inflate the measure (D10, D14).
    activeSeconds: z.number().int().min(0).max(900).optional(),
    stepChanged: z.boolean().optional(),
  })
  .strict();

/** The fields a draft body may carry, which create and patch both take (Invariant 4). */
export const DRAFT_FIELD_KEYS = Object.keys(draftFields.shape);

const salePriceBelowPrice: [(d: { salePrice?: number; price?: number | null }) => boolean, { message: string; path: string[] }] = [
  (d) => d.salePrice === undefined || d.price === undefined || d.price === null || d.salePrice < d.price,
  { message: SALE_ABOVE_PRICE, path: ["salePrice"] },
];

/** The first change makes the draft; `copyFrom` starts it from one of the shop's own products (D11). */
export const productDraftCreateSchema = draftFields.safeExtend({ copyFrom: z.string().trim().min(1).max(64).optional() }).refine(...salePriceBelowPrice);

/** An autosave: only what changed, and the version the device holds (compare-and-set, D11). */
export const productDraftSaveSchema = draftFields.safeExtend({ seenVersion: z.number().int().min(0) }).refine(...salePriceBelowPrice);

/** Put on sale: the version the device holds, and the sale price typed beside the price, which becomes a markdown (Q32). */
export const putOnSaleSchema = z.object({ seenVersion: z.number().int().min(0), salePrice: optionalNumber(rupeeAmount("Sale price")) }).strict();

/** The team's twins: the same bodies plus the reason the shop will read (product-form D11), required where history is written. */
export const teamProductDraftCreateSchema = draftFields.safeExtend({ copyFrom: z.string().trim().min(1).max(64).optional(), reason: teamReasonField }).refine(...salePriceBelowPrice);
export const teamPutOnSaleSchema = z.object({ seenVersion: z.number().int().min(0), salePrice: optionalNumber(rupeeAmount("Sale price")), reason: teamReasonField }).strict();

export type ProductDraftCreateInput = z.infer<typeof productDraftCreateSchema>;
export type ProductDraftSaveInput = z.infer<typeof productDraftSaveSchema>;
export type PutOnSaleBody = z.infer<typeof putOnSaleSchema>;
