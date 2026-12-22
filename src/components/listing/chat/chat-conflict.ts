import { ApiError } from "@/lib/api-error";
import { VERSION_FIELD } from "@server/catalog/product-edit";

export const SET_FAILURE = { OFFLINE: "offline", CONFLICT: "conflict", REFUSED: "refused", FAILED: "failed" } as const;
export type SetFailure = { kind: typeof SET_FAILURE.OFFLINE } | { kind: typeof SET_FAILURE.CONFLICT; who: string } | { kind: typeof SET_FAILURE.REFUSED; message: string } | { kind: typeof SET_FAILURE.FAILED };

/** "Aamir changed this product 2 min ago." out of the server's longer refusal, which goes on to words about the form. */
export function whoChanged(message: string): string {
  const end = message.indexOf(". ");
  return end === -1 ? message : message.slice(0, end + 1);
}

/**
 * What a failed save means for the chat (C9). A reply that never came back may have landed, so it waits and is resent with the
 * same `setId`, which the server answers from what it stored; someone else's change asks which to keep; a refusal gives its
 * reason; anything else is retried by the person.
 */
export function failureOfSet(error: unknown): SetFailure {
  if (!(error instanceof ApiError)) return { kind: SET_FAILURE.FAILED };
  if (error.status === 0) return { kind: SET_FAILURE.OFFLINE };
  if (error.status === 409 && error.details.some((detail) => detail.path === VERSION_FIELD)) return { kind: SET_FAILURE.CONFLICT, who: whoChanged(error.message) };
  if (error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) return { kind: SET_FAILURE.REFUSED, message: error.message };
  return { kind: SET_FAILURE.FAILED };
}
