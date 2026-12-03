import { apiRequest } from "@/lib/api-client";
import type { AlertSwitchInput, NotificationPrefsInput, OrderUpdatesInput } from "@/lib/validation/schemas/notifications.schema";
import type { AlertRowDTO, OrderUpdatesCardDTO } from "@server/campaigns/campaigns.types";
import type { NeedsYouDTO, NotificationPrefsDTO } from "@server/notifications/notification.types";

/** The bell and the member's notification switches (notifications-core D3, D4). */
export const notificationsApiClient = {
  needsYou: (orgId: string, signal?: AbortSignal) => apiRequest<NeedsYouDTO>(`/api/org/${orgId}/notifications`, { signal }),

  saveAlert: (orgId: string, data: AlertSwitchInput) =>
    apiRequest<AlertRowDTO[]>(`/api/org/${orgId}/notifications/alerts`, { method: "PUT", body: data }),

  saveOrderUpdates: (orgId: string, data: OrderUpdatesInput) =>
    apiRequest<OrderUpdatesCardDTO>(`/api/org/${orgId}/notifications/order-updates`, { method: "PUT", body: data }),

  savePrefs: (orgId: string, data: NotificationPrefsInput) =>
    apiRequest<NotificationPrefsDTO>(`/api/org/${orgId}/notifications/prefs`, { method: "PUT", body: data }),
};
