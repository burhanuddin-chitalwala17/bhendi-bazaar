import { BUYER_ALERT, type BuyerAlert } from "@server/campaigns/campaigns.types";
import { z } from "zod";

/** A member's notification switches for one shop (notifications-core D4). The badge and at-once alerts have none. */
export const notificationPrefsSchema = z.object({ morningEmail: z.boolean() }).strict();
export type NotificationPrefsInput = z.infer<typeof notificationPrefsSchema>;

/** The shop's "Order updates on WhatsApp" switch (order-updates R1). */
export const orderUpdatesSchema = z.object({ on: z.boolean() }).strict();
export const alertSwitchSchema = z.object({ alert: z.enum(Object.values(BUYER_ALERT) as [BuyerAlert, ...BuyerAlert[]]), on: z.boolean() }).strict();
export type AlertSwitchInput = z.infer<typeof alertSwitchSchema>;
/** Which row's activity sheet (demand-alerts ux.md "Alert activity"). */
export const alertActivityQuerySchema = z.object({ alert: z.enum(Object.values(BUYER_ALERT) as [BuyerAlert, ...BuyerAlert[]]) }).strict();
export type OrderUpdatesInput = z.infer<typeof orderUpdatesSchema>;
