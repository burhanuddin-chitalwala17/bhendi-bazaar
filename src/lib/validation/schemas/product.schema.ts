import { z } from "zod";
import { optionalNumber, rupeeAmount } from "./common.schemas";
import { ProductFlag } from "@server/catalog/product.flags";
import { MEDIA_KINDS, MAX_MEDIA_PER_PRODUCT } from "@server/catalog/media";
import {
  KEY_FEATURE_MAX,
  KEY_FEATURES_MAX,
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_NAME_MAX,
  PRODUCT_NAME_MIN,
} from "@server/catalog/product-text-limits";

/** Units at one location: far past any shop, and inside the column's int range so a typo is a message, not a 500. */
export const STOCK_MAX = 1_000_000;
const STOCK_TOO_HIGH = "That is more stock than one location can hold — check the number";

/** A picker's "none" option submits `""`; the column stores null. Without this, "On its own" failed `min(1)`. */
const unselectedIsNull = <T extends z.ZodType>(inner: T) =>
  z.preprocess((value) => (typeof value === "string" && value.trim() === "" ? null : value), inner.nullable().optional());

/**
 * One gallery item. `ref` is already an id for YOUTUBE by the time it gets here — the
 * form parses the pasted link so the org member sees "that is not a YouTube link" inline
 * rather than after a round trip (ADR-0013).
 */
export const productMediaSchema = z.object({
  kind: z.enum(MEDIA_KINDS),
  ref: z.string().trim().min(1, "Every gallery item needs a source").max(2048),
  description: z.string().trim().max(500).optional(),
  isThumbnail: z.boolean(),
  // A slot key from the category's shot list; membership is checked by the service, which
  // knows the category (media-library D4). Blank means an extra photograph.
  slot: z.string().trim().max(40).nullish().transform((value) => value || null),
});

/**
 * The gallery rules, all four of them, in the one place both sides read.
 *
 * Three are counts across items, so none is expressible as a database constraint and
 * all three live here (TRD D13, D13a, D16). The fourth — a cover is never a video — is
 * also a database check; it is repeated here so the org member gets a message instead of a
 * constraint violation.
 */
const productMediaListSchema = z
  .array(productMediaSchema)
  .min(1, "Add at least one photograph")
  .max(MAX_MEDIA_PER_PRODUCT, `A product can have at most ${MAX_MEDIA_PER_PRODUCT} gallery items`)
  .refine((media) => media.some((item) => item.kind === "IMAGE"), {
    message: "At least one photograph is required — video alone is not enough",
  })
  .refine((media) => media.filter((item) => item.isThumbnail).length === 1, {
    message: "Choose exactly one photograph as the cover",
  })
  .refine((media) => media.every((item) => !item.isThumbnail || item.kind === "IMAGE"), {
    message: "The cover must be a photograph, not a video",
  })
  .refine((media) => media.every((item) => !item.slot || item.kind === "IMAGE"), {
    message: "Only a photograph fills a slot; a video is always an extra",
  })
  .refine(
    (media) => {
      const slots = media.map((item) => item.slot).filter((slot): slot is string => !!slot);
      return new Set(slots).size === slots.length;
    },
    { message: "Each slot holds one photograph" },
  );

/** An untouched price box is 0 or NaN; both mean the same thing to the shop. */
const PRICE_MISSING = "Add the MRP printed on the pack";

export const ANSWER_UNREADABLE = "This answer could not be read — choose it again, or leave it blank";
export const MEASURE_NOT_A_NUMBER = "Enter a number, or leave it blank";

/** An untouched answer (e.g. a never-ticked checkbox) is held as `undefined`: unanswered, not invalid. */
const untouchedIsNull = <T extends z.ZodType>(inner: T) =>
  z.preprocess((value) => (value === undefined ? null : value), inner);

/** The listing answers a product carries, shared by the save and the readiness preview. */
export const listingAnswerFields = {
  kind: unselectedIsNull(z.string().trim().max(40)),
  familyId: unselectedIsNull(z.string().trim().min(1)),
  brandId: unselectedIsNull(z.string().trim().min(1)),
  // Named messages, not zod's "Invalid input", which told the shop nothing about what to fix.
  facts: z
    .record(z.string(), untouchedIsNull(z.union([z.string(), z.number(), z.boolean(), z.null()], { error: ANSWER_UNREADABLE })))
    .optional(),
  measurements: z
    .record(z.string(), untouchedIsNull(z.union([z.number(), z.null()], { error: MEASURE_NOT_A_NUMBER })))
    .optional(),
};

/**
 * The accepted shape of an admin product payload.
 *
 * Used by the route handler (server authority, Invariant 4) *and* as the form's
 * resolver, so the rules a user sees inline are the rules the server enforces.
 * `slug` is absent deliberately — it is server-generated and frozen.
 */
const productFields = z
  .object({
    // Field copy is product-form ux.md's copy deck: the shop reads it beside the field.
    name: z.string().trim().min(PRODUCT_NAME_MIN, `Name needs ${PRODUCT_NAME_MIN} or more letters`).max(PRODUCT_NAME_MAX),
    // Required to match the form, which has always enforced it.
    description: z.string().trim().min(1, "Description is required").max(PRODUCT_DESCRIPTION_MAX),

    // Rupees as typed; the service converts to paise at its boundary (server/shared/money).
    price: z.number({ message: PRICE_MISSING }).positive(PRICE_MISSING).pipe(rupeeAmount("MRP")),
    salePrice: optionalNumber(rupeeAmount("Sale price")),
    currency: z.string().length(3).optional(),

    orgId: z.string().min(1, "Organisation is required"),
    categoryId: z.string().min(1, "Pick a category"),

    tags: z.array(z.string()).optional(),
    flags: z.array(z.enum(ProductFlag)).optional(),

    // `thumbnail` is absent deliberately, like `slug`: it is derived from the cover and
    // owned by the server, so accepting it would be accepting a value we overwrite.
    media: productMediaListSchema,

    weight: z.number({ message: "Add the weight after packaging" }).positive("Weight after packaging must be greater than 0"),

    sizes: z.array(z.string()).optional(),
    colors: z.array(z.string()).optional(),

    // Stock is per pickup location (stock-locations R2/R3): whoever adds a product
    // names where it sits and how many are there. An unchosen location is an error,
    // not a default — but zero everywhere is legitimate: a sold-out product still
    // has to be editable, and a listing is often created before the stock arrives.
    stockLocations: z
      .array(
        z.object({
          orgAddressId: z.string().min(1),
          quantity: z.number().int("Stock must be a whole number").min(0, "Stock cannot be negative").max(STOCK_MAX, STOCK_TOO_HIGH),
          // The client's claim of what it loaded, not a server-owned value: the save is a
          // compare-and-set against it, so a stale editor is refused rather than winning.
          seenQuantity: z.number().int().min(0).optional(),
        })
      )
      .min(1, "Choose at least one pickup location")
      .refine(
        (rows) => new Set(rows.map((row) => row.orgAddressId)).size === rows.length,
        { message: "Each location may appear only once" }
      ),
    sku: z.string().trim().max(64).optional(),
    // Strict fields every marketplace shares, and the points a marketplace shows first
    // (channel-listings Q6, D7). MRP in rupees as typed, like price.
    // An emptied box is null, which clears the stored MRP; absent leaves it (channel-listings D7).
    mrp: z.preprocess((v) => (v === "" || (typeof v === "number" && Number.isNaN(v)) ? null : v), rupeeAmount("MRP").nullable()).optional(),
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

    /**
     * The listing vocabulary's answers
     * ([listing-vocabulary](../../../../docs/specs/listing-vocabulary/)).
     *
     * `productType` is absent deliberately, like `slug` and `thumbnail`: it is resolved from the
     * category tree on save and owned by the server, so accepting it would be accepting a value
     * we overwrite (Invariant 4).
     *
     * `facts` and `measurements` carry bare answers here, never the stored `{value, origin}`
     * shape — origin is the server's word for where a value came from, and a request that could
     * set it could claim a shop typed something it inherited.
     */
    ...listingAnswerFields,
  });

// A cross-field rule neither side could enforce alone, attributed to the field a
// user would correct.
const salePriceBelowPrice: [(d: { salePrice?: number; price: number }) => boolean, { message: string; path: string[] }] = [
  (d) => d.salePrice === undefined || d.salePrice < d.price,
  { message: "Sale price must be below the MRP", path: ["salePrice"] },
];

export const productFormSchema = productFields.refine(...salePriceBelowPrice);

export type ProductFormSchemaInput = z.infer<typeof productFormSchema>;

/**
 * The fields still marked as an AI suggestion, each with the `Writing` id whose value it holds (ai-listing-assist D15).
 * A closed set of four; the service checks each id belongs to this product's own replies.
 */
export const suggestionMarksSchema = z
  .object({
    name: z.string().trim().min(1).max(64).optional(),
    description: z.string().trim().min(1).max(64).optional(),
    keyFeatures: z.string().trim().min(1).max(64).optional(),
    categoryId: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

/**
 * An edit: the product as above plus the version the form was opened at (product-form D6). The save
 * is a compare-and-set on it, so it is the client's claim of what it loaded, never a value written.
 */
export const productEditSchema = productFormSchema.safeExtend({
  seenVersion: z.number().int().min(0),
  // Only an edit carries marks: "Use this" on a product on sale marks on the device until Save (ai-listing-assist D15).
  suggestionMarks: suggestionMarksSchema.optional(),
});

/**
 * Why the Bhendi Bazaar team is changing a shop's product, which the shop reads (product-form D11,
 * Q22). Required on every team save; the shop's own saves never carry it.
 */
export const TEAM_REASON_REQUIRED = "Say why — the shop will read it.";
export const teamReasonField = z
  .string({ error: TEAM_REASON_REQUIRED })
  .trim()
  .min(3, TEAM_REASON_REQUIRED)
  .max(200, "Keep the reason to 200 characters");

/** A team create: the product as the shop's form sends it, plus the reason. */
export const teamProductFormSchema = productFormSchema.safeExtend({ reason: teamReasonField });

/** A team edit: the shop's edit, plus the reason. */
export const teamProductEditSchema = productFields
  .omit({ orgId: true }) // the product's own org; the body never names one
  .extend({ seenVersion: z.number().int().min(0), reason: teamReasonField, suggestionMarks: suggestionMarksSchema.optional() })
  .refine(...salePriceBelowPrice);

/** Field names the product form owns, so server details can be routed to them. */
export const PRODUCT_FORM_FIELDS = [
  "name", "description", "price", "salePrice", "currency",
  "orgId", "categoryId", "tags", "flags", "media",
  "weight", "sizes", "colors", "stockLocations", "sku", "lowStockThreshold", "mrp", "barcode", "keyFeatures",
  "kind", "familyId", "brandId", "facts", "measurements",
] as const;

/**
 * Archiving a product, or restoring it (ADR-0029).
 *
 * A parsed body rather than two verbs, so the intent is explicit and idempotent: a
 * client that means "on sale" says so, instead of a POST whose meaning depends on the
 * current state. `archivedAt` itself is never accepted — the server sets the clock
 * (Invariant 4).
 */
export const productArchiveSchema = z.object({
  archived: z.boolean({ message: "Say whether the product should be archived" }),
});

export type ProductArchiveInput = z.infer<typeof productArchiveSchema>;

/**
 * The unsaved answers a readiness hint is judged on (product-form D4). Only what readiness reads:
 * no price, stock or org, and a blank category is allowed — it simply has nothing to say yet.
 */
export const productReadinessSchema = z.object({
  categoryId: z.string().trim().max(64).default(""),
  kind: listingAnswerFields.kind,
  familyId: listingAnswerFields.familyId,
  brandId: listingAnswerFields.brandId,
  facts: listingAnswerFields.facts,
});

export type ProductReadinessInput = z.infer<typeof productReadinessSchema>;
