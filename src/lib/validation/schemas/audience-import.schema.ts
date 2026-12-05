import { z } from "zod";

import { columnMatchSchema, type ColumnMatch } from "@server/audience/contact-import.types";
import { DomainError } from "@server/shared/domain-error";

export const IMPORT_FILE_MESSAGE = "Pick a CSV or spreadsheet with a phone column.";
/** A 5,000-row sheet is well under this; a bigger file is not a contact list. */
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const filename = z
  .string()
  .max(200)
  .refine((n) => /\.(csv|xlsx)$/i.test(n), IMPORT_FILE_MESSAGE);

/** The file and, once the shop has changed it, its column match (audience Q15). */
export function readImportUpload(form: FormData): { file: File; columns: ColumnMatch | null } {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_IMPORT_BYTES || !filename.safeParse(file.name).success) {
    throw new DomainError(IMPORT_FILE_MESSAGE);
  }
  const raw = form.get("columns");
  if (raw === null || raw === "") return { file, columns: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(raw));
  } catch {
    throw new DomainError(IMPORT_FILE_MESSAGE);
  }
  return { file, columns: columnMatchSchema.parse(parsed) };
}
