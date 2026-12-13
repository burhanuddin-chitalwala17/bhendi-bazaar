import { z } from "zod";

/** A file of contacts (audience R4, D3, Q15). */
export const IMPORT_STATE = { QUEUED: "QUEUED", DONE: "DONE" } as const;
export type ImportState = (typeof IMPORT_STATE)[keyof typeof IMPORT_STATE];

export const MAX_IMPORT_ROWS = 5_000;
export const IMPORT_PAGE = 500;
export const IMPORT_SAMPLES = 5;

/** Which of the file's columns hold the phone, name and email; keys are the lower-cased headers. */
export const columnMatchSchema = z
  .object({
    phone: z.string().min(1).max(200),
    name: z.string().min(1).max(200).nullable().default(null),
    email: z.string().min(1).max(200).nullable().default(null),
  })
  .strict();
export type ColumnMatch = z.infer<typeof columnMatchSchema>;

/** One valid row, normalised: the phone in E.164. */
export const importRowSchema = z.object({ phone: z.string(), name: z.string().nullable(), email: z.string().nullable() });
export type ImportRow = z.infer<typeof importRowSchema>;

/** What the sheet shows before Add: the counts, and 5 rows with the phone masked (Q19). */
export interface ImportPreviewDTO {
  headers: string[];
  /** Null when no column holds phone numbers: the shop picks one (ux.md: Refused). */
  columns: ColumnMatch | null;
  total: number;
  valid: number;
  skipped: number;
  /** Valid rows already stopped on WhatsApp for this shop: they stay stopped. */
  stopped: number;
  samples: { name: string | null; last4: string }[];
}

/** A file, as a list's "From file" condition names it (Q30). */
export interface ContactImportDTO {
  id: string;
  filename: string;
  valid: number;
}
