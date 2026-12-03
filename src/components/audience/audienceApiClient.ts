import { apiRequest } from "@/lib/api-client";
import type { CreateListInput } from "@/lib/validation/schemas/audience-list.schema";
import type { ListFilter, ListSelection } from "@server/audience/contact-list.types";

/** The Audience page's one call: Show, which records the view (audience A5, Q19). */
export const audienceApiClient = {
  showNumber(orgId: string, contactId: string) {
    return apiRequest<{ phone: string }>(`/api/org/${orgId}/audience/contacts/${contactId}/number`, { method: "POST" });
  },
};

/** Lists (audience R5, D4): make one, count a filter while it is made, add picked contacts. */
export const listsApiClient = {
  create(orgId: string, body: CreateListInput) {
    return apiRequest<{ list: { id: string; optedIn: number; picked?: number } }>(`/api/org/${orgId}/audience/lists`, { method: "POST", body });
  },
  count(orgId: string, filter: ListFilter, signal?: AbortSignal) {
    return apiRequest<{ optedIn: number }>(`/api/org/${orgId}/audience/lists/count`, { method: "POST", body: { filter }, signal });
  },
  addTo(orgId: string, listId: string, selection: ListSelection) {
    return apiRequest<{ list: { optedIn: number; picked: number } }>(`/api/org/${orgId}/audience/lists/${listId}/members`, { method: "POST", body: { selection } });
  },
};
