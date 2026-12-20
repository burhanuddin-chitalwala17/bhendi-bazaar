import { z } from "zod";
import { MARKETPLACE_CHANNELS } from "@server/channels/channel-connection.types";
import { BATCH_PHOTO_MAX, PHOTO_STATE, SELECTION_MAX, VALUE_FIELD } from "@server/listing/bulk/batch.types";
import { BULK_LABEL_MAX } from "@server/content/writing/reply";
import { rupeeAmount } from "./common.schemas";
import { STOCK_MAX } from "./product.schema";

/** The device's count of seconds spent, sent with every batch command (D11); capped like a draft save's. */
const activeSeconds = z.number().int().min(0).max(900).optional();

/** A SHA-256 in hex: the device hashes the shrunk bytes so a retried upload finds its asset (D2). */
const contentHash = z.string().regex(/^[0-9a-f]{64}$/i, "Not a SHA-256 hash").transform((value) => value.toLowerCase());

/** `POST /listing-batches`: nothing but the count. The org is the scope's, never the body's. */
export const batchCreateSchema = z.object({ activeSeconds }).strict();

/** `POST …/photos`: every picked file, registered before any bytes move. */
export const batchPhotosSchema = z
  .object({
    photos: z
      .array(z.object({ clientKey: z.string().trim().min(1).max(64), contentHash: contentHash.optional() }).strict())
      .min(1)
      .max(BATCH_PHOTO_MAX),
    activeSeconds,
  })
  .strict();

/** `PATCH …/photos/[clientKey]`: one photo's outcome. An uploaded one names its asset. */
export const batchPhotoReportSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal(PHOTO_STATE.UPLOADED), assetId: z.string().trim().min(1).max(64), activeSeconds }).strict(),
  z.object({ state: z.literal(PHOTO_STATE.FAILED), activeSeconds }).strict(),
  z.object({ state: z.literal(PHOTO_STATE.WAITING), activeSeconds }).strict(),
]);

/** `POST …/close`. */
export const batchCloseSchema = z.object({ activeSeconds }).strict();

/** `GET current?since=`: the version the device holds; absent or unreadable asks for the full read. */
export const batchSinceSchema = z.coerce.number().int().min(0).catch(-1);

/** `POST …/sort` and `POST …/sort-myself`: nothing but the count. */
export const batchSortSchema = z.object({ activeSeconds }).strict();

/**
 * `PUT …/groups`: the whole list the shop left on screen, with the version they read (D4). Photos are asset ids of this
 * batch; the service checks that each is, appears once, and that the list makes at most 20 products. A group with no
 * photo is not a group, so removing the last photo of one removes it.
 */
export const batchGroupsSchema = z
  .object({
    version: z.number().int().min(1),
    groups: z
      .array(
        z
          .object({
            label: z.string().trim().min(1).max(BULK_LABEL_MAX),
            notSure: z.boolean(),
            familyKey: z.string().trim().min(1).max(30).nullable(),
            colours: z.record(z.string().max(64), z.string().trim().min(1).max(30)),
            photoAssetIds: z.array(z.string().trim().min(1).max(64)).min(1).max(BATCH_PHOTO_MAX),
          })
          .strict(),
      )
      // Empty is allowed: every photo removed is a state the shop can leave and come back to (B3 Empty); Make drafts refuses it.
      .max(BATCH_PHOTO_MAX + 1),
    activeSeconds,
  })
  .strict();

/** `POST …/make`: nothing but the count. */
export const batchMakeSchema = z.object({ activeSeconds }).strict();

/** `POST …/groups/[groupId]/suggest`: "Try again" on a row is the form's ask on that product, with the device's id for the tap. */
export const batchSuggestRetrySchema = z
  .object({ askId: z.string().uuid("Ask id must be a uuid"), notes: z.string().trim().max(2_000, "Keep the notes shorter").default("") })
  .strict();

/** One product of a selection with the version the device read it at: every write to it is compared against that (D7, D8, D9). */
const selected = z.object({ productId: z.string().trim().min(1).max(64), seenVersion: z.number().int().min(1) }).strict();
const selection = z
  .array(selected)
  .min(1, "Tick at least one product.")
  .max(SELECTION_MAX, "Choose up to 20 products.")
  .refine((rows) => new Set(rows.map((row) => row.productId)).size === rows.length, { message: "A product can be chosen once." });
const factKey = z.string().trim().min(1).max(40);

/**
 * `POST …/answers`: "Apply to these" writes one answer to each ticked product; "Not sure" writes nothing and records a skip
 * (D7). The answer is the card's own: a permitted choice's key, a typed text, a number or a yes or no; the service checks it
 * against the question each product is asked, so what the body says it is never decides what is stored.
 */
export const batchAnswersSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("apply"), factKey, answer: z.union([z.string().trim().min(1).max(200), z.number().finite(), z.boolean()]), products: selection, activeSeconds }).strict(),
  z.object({ mode: z.literal("skip"), factKey, productIds: z.array(z.string().trim().min(1).max(64)).min(1).max(SELECTION_MAX).refine((ids) => new Set(ids).size === ids.length, { message: "A product can be chosen once." }), activeSeconds }).strict(),
]);

/** `POST …/answers/read`: a typed "Other", read as one of the fact's permitted answers (D7). */
export const batchAnswerReadSchema = z.object({ factKey, text: z.string().trim().min(1, "Type an answer first.").max(200, "Keep it shorter."), activeSeconds }).strict();

/** `POST …/answers/[answerId]/undo`. */
export const batchUndoSchema = z.object({ activeSeconds }).strict();

/**
 * `POST …/values`: one number for a ticked selection, sent only after the read-back is confirmed (D8). Price and MRP are
 * rupees as typed (the server makes paise), weight is kilograms, stock a whole count at one location. `confirmUnusual` is
 * set when the shop typed an amount again after being told it is unusual for the category.
 */
export const batchValuesSchema = z.discriminatedUnion("field", [
  z.object({ field: z.literal(VALUE_FIELD.PRICE), amount: rupeeAmount("Price"), confirmUnusual: z.boolean().optional(), products: selection, activeSeconds }).strict(),
  z.object({ field: z.literal(VALUE_FIELD.MRP), amount: rupeeAmount("MRP"), products: selection, activeSeconds }).strict(),
  z.object({ field: z.literal(VALUE_FIELD.WEIGHT), amount: z.number().positive("Weight must be greater than 0").max(1000, "Check the weight").finite(), products: selection, activeSeconds }).strict(),
  z.object({
    field: z.literal(VALUE_FIELD.STOCK),
    amount: z.number().int("Stock must be a whole number").min(0, "Stock cannot be negative").max(STOCK_MAX, "That is more stock than one location can hold — check the number"),
    locationId: z.string().trim().min(1).max(64).optional(),
    products: selection,
    activeSeconds,
  }).strict(),
]);

/**
 * `POST …/put-on-sale`: the ticked products, each with the version the queue showed (D9), and the marketplaces left ticked in
 * B7 (sale-preview D5): each product gets those that are ready for it, so no per-product choice is asked.
 */
export const batchPutOnSaleSchema = z
  .object({ products: selection, channels: z.array(z.enum(MARKETPLACE_CHANNELS)).max(MARKETPLACE_CHANNELS.length).default([]), activeSeconds })
  .strict();

/** `GET …/put-on-sale/preview?ids=a,b`: the ticked products, comma-separated; the counts need no versions (sale-preview D5). */
export const batchSalePreviewQuerySchema = z
  .object({
    ids: z
      .string()
      .transform((raw) => raw.split(",").map((id) => id.trim()))
      .pipe(
        z
          .array(z.string().min(1).max(64))
          .min(1, "Tick at least one product.")
          .max(SELECTION_MAX, "Choose up to 20 products.")
          .refine((ids) => new Set(ids).size === ids.length, { message: "A product can be chosen once." }),
      ),
  })
  .strict();
