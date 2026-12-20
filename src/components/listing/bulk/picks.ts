import { BATCH_PHOTO_MAX } from "@server/listing/bulk/batch.types";
import { ALLOWED_IMAGE_TYPES } from "@server/catalog/image-paths";

/** What picking files made of them (B1): the first 50 that are photos, and what was left out and why. */
export interface PickOutcome<T> {
  kept: T[];
  /** Names of files that are not photos, in the order picked. */
  notPhotos: string[];
  /** How many were picked beyond the room left, when the cap cut some. */
  picked: number | null;
}

export const isPhotoType = (type: string): boolean => (ALLOWED_IMAGE_TYPES as readonly string[]).includes(type) || type.startsWith("image/");

/**
 * The files to keep out of those picked, given how many the batch already holds (R1, A2): non-photos are left out first, then
 * only the room left under 50 is kept. `picked` is the number the person chose, for "You picked 60".
 */
export function takePicks<T extends { name: string; type: string }>(files: readonly T[], already: number): PickOutcome<T> {
  const photos = files.filter((file) => isPhotoType(file.type));
  const notPhotos = files.filter((file) => !isPhotoType(file.type)).map((file) => file.name);
  const room = Math.max(0, BATCH_PHOTO_MAX - already);
  const kept = photos.slice(0, room);
  return { kept, notPhotos, picked: already + photos.length > BATCH_PHOTO_MAX ? already + photos.length : null };
}
