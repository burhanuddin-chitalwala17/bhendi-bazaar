import { z } from "zod";
import { assistSettings } from "@server/listing/assist-settings";

/**
 * The ask for a suggestion (ai-listing-assist D16): one id made by the device for each tap, so a retry replays rather
 * than counts twice (Q36), and the notes. It names no photo, model or field: the photos are the product's own, read on
 * the server (Q35), and what an ask may fill is the server's closed set (Q2).
 */
export const suggestRequestSchema = z
  .object({
    askId: z.string().uuid("Ask id must be a uuid"),
    notes: z.string().trim().max(assistSettings().notesMaxChars, "Keep the notes shorter").default(""),
  })
  .strict();

export type SuggestRequestInput = z.input<typeof suggestRequestSchema>;
