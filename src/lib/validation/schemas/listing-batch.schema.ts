import { z } from "zod";
import { BATCH_PHOTO_MAX, PHOTO_STATE } from "@server/listing/bulk/batch.types";
import { BULK_LABEL_MAX } from "@server/content/writing/reply";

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
      .min(1)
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
