import { z } from "zod";

/** The Grow card's switch for the store page's "Get offers on WhatsApp" (audience Q40). */
export const storeButtonSchema = z.object({ on: z.boolean() }).strict();
export type StoreButtonBody = z.infer<typeof storeButtonSchema>;
