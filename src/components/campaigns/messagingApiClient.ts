import { apiRequest } from "@/lib/api-client";
import type {
  MessagingAdvancedInput,
  MessagingHoursInput,
  MessagingLimitInput,
  NewTemplateBody,
} from "@/lib/validation/schemas/messaging.schema";
import type { MessagingPageDTO, SendHeldResult, TemplateDTO } from "@server/campaigns/campaigns.types";

/** Messaging settings and templates (whatsapp-sending R2, R3, R6, R8). */
export const messagingApiClient = {
  saveLimit: (orgId: string, data: MessagingLimitInput) =>
    apiRequest<MessagingPageDTO>(`/api/org/${orgId}/messaging/limit`, { method: "PUT", body: data }),

  saveHours: (orgId: string, data: MessagingHoursInput) =>
    apiRequest<MessagingPageDTO>(`/api/org/${orgId}/messaging/hours`, { method: "PUT", body: data }),

  saveAdvanced: (orgId: string, data: MessagingAdvancedInput) =>
    apiRequest<MessagingPageDTO>(`/api/org/${orgId}/messaging/advanced`, { method: "PUT", body: data }),

  sendHeld: (orgId: string) =>
    apiRequest<{ result: SendHeldResult; page: MessagingPageDTO }>(`/api/org/${orgId}/messaging/send-held`, { method: "POST" }),

  createTemplate: (orgId: string, data: NewTemplateBody) =>
    apiRequest<{ template: TemplateDTO }>(`/api/org/${orgId}/messaging/templates`, { method: "POST", body: data }),

  archiveTemplate: (orgId: string, id: string) =>
    apiRequest<void>(`/api/org/${orgId}/messaging/templates/${encodeURIComponent(id)}`, { method: "DELETE" }),
};
