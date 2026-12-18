import { z } from "zod";
import { BATCH_PHOTO_MAX, PHOTO_STATE } from "@server/listing/bulk/batch.types";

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
