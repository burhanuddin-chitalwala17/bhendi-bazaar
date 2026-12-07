import { createHash } from "node:crypto";

/** The nightly pass falls between 01:00 and 05:00 in India (19:30–23:30 UTC), each number at its own minute (D5). */
const NIGHT_START_UTC_MINUTES = 19 * 60 + 30;
const NIGHT_SECONDS = 4 * 3_600;
export const DAY_SECONDS = 86_400;
/** Longer than the night's window, shorter than a day. */
export const FULL_AGAIN_AFTER_MS = 12 * 3_600_000;

/** Seconds from `now` to the number's next slot in the night, spread by a hash of its id. */
export function untilNightSlot(connectionId: string, now: Date): number {
  const offset = createHash("sha256").update(connectionId).digest().readUInt32BE(0) % NIGHT_SECONDS;
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  let at = midnight + (NIGHT_START_UTC_MINUTES * 60 + offset) * 1_000;
  if (at <= now.getTime()) at += DAY_SECONDS * 1_000;
  return Math.ceil((at - now.getTime()) / 1_000);
}
