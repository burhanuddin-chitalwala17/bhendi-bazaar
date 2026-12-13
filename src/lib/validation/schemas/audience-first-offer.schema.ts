import { z } from "zod";

/** Send first offer (audience D5): the product it names and the count the button showed; the cost is the server's. */
export const startFirstOfferSchema = z
  .object({
    productId: z.string().min(1).max(64),
    count: z.number().int().positive().max(1_000_000),
  })
  .strict();
export type StartFirstOfferBody = z.infer<typeof startFirstOfferSchema>;
