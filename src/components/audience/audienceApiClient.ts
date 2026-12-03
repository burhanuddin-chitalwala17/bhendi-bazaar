import { apiRequest } from "@/lib/api-client";

/** The Audience page's one call: Show, which records the view (audience A5, Q19). */
export const audienceApiClient = {
  showNumber(orgId: string, contactId: string) {
    return apiRequest<{ phone: string }>(`/api/org/${orgId}/audience/contacts/${contactId}/number`, { method: "POST" });
  },
};
