import { z } from "zod";
import type { JobSpec } from "./jobs.types";

const checkoutOptIn = z.object({
  orderId: z.string().min(1),
  shops: z.array(z.string().min(1)).min(1),
  /** The order's phone as typed; audience normalises it. */
  phone: z.string().nullable(),
  email: z.string().nullable(),
  /** The name on the order, for a contact the shop has not named. */
  name: z.string().nullable(),
  /** The checkout box's wording version the buyer ticked (audience D1). */
  version: z.string().min(1),
  /** When the buyer ticked it (the order's creation): a STOP since then outranks the box (audience Q27). */
  tickedAt: z.string().datetime(),
});
export type CheckoutOptInPayload = z.infer<typeof checkoutOptIn>;

/**
 * A ticked checkout box, handed on once the order is paid (audience D1, consent-core Q8), shared so
 * checkout never imports audience. Handled in `server/audience/audience.jobs.ts`.
 */
export const checkoutOptInSpec: JobSpec<CheckoutOptInPayload> = {
  type: "audience.checkout-opt-in",
  schema: checkoutOptIn,
  // A deploy ships the site first: the job waits for the worker that knows it.
  retry: { limit: 12, delaySeconds: 60 },
};
