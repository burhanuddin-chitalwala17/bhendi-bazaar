import { z } from "zod";
import { VOICE_BOX, VOICE_MAX_BYTES, VOICE_MAX_DURATION_MS, VOICE_MIMES } from "@server/content/voice/voice.constants";

/**
 * A spoken note's create (voice-input D3): the box it is for, the fact it answers, its type, length and size as the device
 * declares them. The server checks the size again against the object itself; nothing here names a user, a shop or a product.
 */
export const voiceNoteCreateSchema = z
  .object({
    box: z.enum([VOICE_BOX.NOTES, VOICE_BOX.CHAT, VOICE_BOX.ANSWER]),
    factKey: z.string().trim().regex(/^[A-Za-z0-9_.:-]{1,64}$/, "Fact key is not valid").nullish(),
    mime: z.enum(VOICE_MIMES as [string, ...string[]]),
    durationMs: z.number().int().min(1, "A note has no length").max(VOICE_MAX_DURATION_MS, "A note is at most two minutes"),
    bytes: z.number().int().min(1, "A note has no size").max(VOICE_MAX_BYTES, "A note is at most 3 MB"),
  })
  .strict()
  // A card's Other box says which question it answers; the other boxes answer none.
  .refine((v) => (v.box === VOICE_BOX.ANSWER) === !!v.factKey, { message: "Only an answer box names a fact", path: ["factKey"] });

export type VoiceNoteCreateInput = z.input<typeof voiceNoteCreateSchema>;

/** A box's notes written out and waiting to be received (D6). */
export const voiceNoteListQuerySchema = z.object({
  box: z.enum([VOICE_BOX.NOTES, VOICE_BOX.CHAT, VOICE_BOX.ANSWER]),
  factKey: z.string().trim().regex(/^[A-Za-z0-9_.:-]{1,64}$/).nullish(),
});

/** A note id is one we made: a uuid. */
export const voiceNoteIdSchema = z.string().uuid("Note id must be a uuid");
