import { apiRequest } from "@/lib/api-client";
import type { NotificationPrefsInput, OrderUpdatesInput } from "@/lib/validation/schemas/notifications.schema";
import type { OrderUpdatesCardDTO } from "@server/campaigns/campaigns.types";
import type { NeedsYouDTO, NotificationPrefsDTO } from "@server/notifications/notification.types";

/** The bell and the member's notification switches (notifications-core D3, D4). */
export const notificationsApiClient = {
  needsYou: (orgId: string, signal?: AbortSignal) => apiRequest<NeedsYouDTO>(`/api/org/${orgId}/notifications`, { signal }),

  saveOrderUpdates: (orgId: string, data: OrderUpdatesInput) =>
    apiRequest<OrderUpdatesCardDTO>(`/api/org/${orgId}/notifications/order-updates`, { method: "PUT", body: data }),

  savePrefs: (orgId: string, data: NotificationPrefsInput) =>
    apiRequest<NotificationPrefsDTO>(`/api/org/${orgId}/notifications/prefs`, { method: "PUT", body: data }),
};
