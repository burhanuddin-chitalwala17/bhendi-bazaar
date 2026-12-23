import { DomainError } from "@server/shared/domain-error";

import { assistRefusalMessage } from "./assist-counts";
import { ASSIST_PROBLEM, ASSIST_REASON_PATH, type AssistRefusal } from "./assist.types";
import { assistSettings } from "./assist-settings";

/** A refused ask in the error envelope: the words for the device, and the reason code under `details` for it to map (D16). */
export function assistRefused(reason: AssistRefusal, until: Date | null): DomainError {
  const message = assistRefusalMessage(reason, { dailyProducts: assistSettings().shopDailyProducts, until });
  return new DomainError(message, { status: 429, details: [{ path: ASSIST_REASON_PATH, message: reason }] });
}

/** A request that cannot be answered for a reason other than a limit; the code travels the same way. */
export function assistProblem(code: keyof typeof ASSIST_PROBLEM, message: string, status = 400): DomainError {
  return new DomainError(message, { status, details: [{ path: ASSIST_REASON_PATH, message: ASSIST_PROBLEM[code] }] });
}

/** The reason code a refused ask carries under `details`, or null when the error is not a refusal of an ask (bulk-photo-drop D5). */
export function refusalReasonOf(error: unknown): string | null {
  if (!(error instanceof DomainError) || error.status !== 429) return null;
  return error.details?.find((d) => d.path === ASSIST_REASON_PATH)?.message ?? null;
}
