import { apiRequest } from "@/lib/api-client";
import type { AssistUsageDTO, SuggestionResultDTO } from "@server/listing/assist.types";
import type { ListingQuestionsDTO } from "@server/listing/listing-questions.types";

/** The device waits 15 seconds from the tap (ai-listing-assist Q20); the server stops applying before that. */
export const SUGGEST_TIMEOUT_MS = 15_000;

/**
 * Where the assistant's calls live: the shop's own portal, or the team's twin of it (Q37). Literal paths, so the
 * reachability guard sees every caller. The form's hooks build on this.
 */
export const assistApiClient = {
  suggest(orgId: string, productId: string, input: { askId: string; notes: string; readId?: string }, team: boolean, signal?: AbortSignal, timeoutMs: number = SUGGEST_TIMEOUT_MS) {
    const url = team ? `/api/admin/products/${encodeURIComponent(productId)}/suggest` : `/api/org/${encodeURIComponent(orgId)}/products/${encodeURIComponent(productId)}/suggest`;
    return apiRequest<SuggestionResultDTO>(url, { method: "POST", body: input, signal, timeoutMs });
  },

  usage(orgId: string, team: boolean, signal?: AbortSignal) {
    const url = team ? `/api/admin/orgs/${encodeURIComponent(orgId)}/assist/usage` : `/api/org/${encodeURIComponent(orgId)}/assist/usage`;
    return apiRequest<AssistUsageDTO>(url, { signal });
  },

  questions(orgId: string, productId: string, team: boolean, signal?: AbortSignal) {
    const url = team ? `/api/admin/products/${encodeURIComponent(productId)}/questions` : `/api/org/${encodeURIComponent(orgId)}/products/${encodeURIComponent(productId)}/questions`;
    return apiRequest<ListingQuestionsDTO>(url, { signal });
  },
};
