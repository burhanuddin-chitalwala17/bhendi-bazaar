import { apiRequest } from "@/lib/api-client";
import type { StoreButtonBody } from "@/lib/validation/schemas/audience-store-button.schema";
import type { StartFirstOfferBody } from "@/lib/validation/schemas/audience-first-offer.schema";
import type { FirstOfferRunDTO } from "@server/audience/first-offer.types";
import type { CreateListInput } from "@/lib/validation/schemas/audience-list.schema";
import type { ColumnMatch, ImportPreviewDTO } from "@server/audience/contact-import.types";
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

const importForm = (file: File, columns: ColumnMatch | null) => {
  const form = new FormData();
  form.set("file", file);
  if (columns) form.set("columns", JSON.stringify(columns));
  return form;
};

/** Add from a file (audience R4, A3): its counts first, then Add. */
export const importsApiClient = {
  preview(orgId: string, file: File, columns: ColumnMatch | null) {
    return apiRequest<{ preview: ImportPreviewDTO }>(`/api/org/${orgId}/audience/imports/preview`, { method: "POST", body: importForm(file, columns) });
  },
  start(orgId: string, file: File, columns: ColumnMatch) {
    return apiRequest<{ import: { id: string; valid: number } }>(`/api/org/${orgId}/audience/imports`, { method: "POST", body: importForm(file, columns) });
  },
};

/** Send first offer (audience R8, D5): the run starts and goes up to 100 a day. */
export const firstOfferApiClient = {
  start(orgId: string, body: StartFirstOfferBody) {
    return apiRequest<{ run: FirstOfferRunDTO }>(`/api/org/${orgId}/audience/first-offer`, { method: "POST", body });
  },
};

/** The Grow card's switch for the store page's "Get offers on WhatsApp" (audience Q40). */
export const storeButtonApiClient = {
  set(orgId: string, body: StoreButtonBody) {
    return apiRequest<{ on: boolean }>(`/api/org/${orgId}/audience/store-button`, { method: "PUT", body });
  },
};
