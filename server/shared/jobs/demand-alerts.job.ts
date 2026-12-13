import { z } from "zod";
import type { JobSpec } from "./jobs.types";

/**
 * The facts demand alerts start from (notification-hub/demand-alerts D1): each emitted by the domain where the
 * fact changes, on its own transaction, so no emitter imports notifications. Handlers: `server/notifications/notifications.jobs.ts`.
 */

/** List prices that fell, one job per save or bulk edit (R2). */
export const priceCutPayload = z.object({
  cuts: z.array(z.object({ productId: z.string(), fromPaise: z.number().int(), toPaise: z.number().int() })).min(1),
});
export const priceCutSpec: JobSpec<z.infer<typeof priceCutPayload>> = { type: "alerts.price-cut", schema: priceCutPayload };

/** An offer saved, run when it starts, so an offer that begins on the clock still alerts (hazard; Q11). */
export const offerStartedPayload = z.object({ promotionId: z.string(), startsAt: z.string() });
export const offerStartedSpec: JobSpec<z.infer<typeof offerStartedPayload>> = { type: "alerts.offer-started", schema: offerStartedPayload };

/** Products whose stock went from none to some, in one transaction (R3). */
export const restockedPayload = z.object({ productIds: z.array(z.string()).min(1) });
export const restockedSpec: JobSpec<z.infer<typeof restockedPayload>> = { type: "alerts.restocked", schema: restockedPayload };

/** Due an hour after a cart's last change; a later change moves the version, so this one finds nothing (R4). */
export const cartLeftPayload = z.object({ cartId: z.string(), version: z.number().int() });
export const cartLeftSpec: JobSpec<z.infer<typeof cartLeftPayload>> = { type: "alerts.cart-left", schema: cartLeftPayload };
export const CART_LEFT_AFTER_MS = 60 * 60 * 1000;

/** A bid that took the lead from someone; `outbidBidId` is the lead it took, fixed when the bid commits (R5). */
export const outbidPayload = z.object({ eventId: z.string(), bidId: z.string(), outbidBidId: z.string() });
export const outbidSpec: JobSpec<z.infer<typeof outbidPayload>> = { type: "alerts.outbid", schema: outbidPayload };

/** Due an hour before an auction's close; `endAt` names the close it was scheduled for (R5). */
export const endingSoonPayload = z.object({ eventId: z.string(), endAt: z.string() });
export const endingSoonSpec: JobSpec<z.infer<typeof endingSoonPayload>> = { type: "alerts.ending-soon", schema: endingSoonPayload };
export const ENDING_SOON_BEFORE_MS = 60 * 60 * 1000;
