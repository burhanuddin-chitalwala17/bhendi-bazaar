/**
 * The day and month as India counts them, as instants (ai-listing-assist trd D9). The AI limits
 * reset at Indian midnight, not UTC's; India keeps no daylight saving, so the offset is fixed.
 */
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface IstWindow {
  start: Date;
  /** Exclusive. */
  end: Date;
}

/** `now` moved so that its UTC fields read India's wall clock. */
const wall = (now: Date) => new Date(now.getTime() + IST_OFFSET_MS);
const instant = (wallMs: number) => new Date(wallMs - IST_OFFSET_MS);

export function istDayWindow(now: Date): IstWindow {
  const w = wall(now);
  const start = Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate());
  return { start: instant(start), end: instant(start + DAY_MS) };
}

export function istMonthWindow(now: Date): IstWindow {
  const w = wall(now);
  return {
    start: instant(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), 1)),
    end: instant(Date.UTC(w.getUTCFullYear(), w.getUTCMonth() + 1, 1)),
  };
}

/** "January" for an instant in India's January: the words after "until 1" when a monthly limit lifts. */
export function istMonthName(at: Date): string {
  return at.toLocaleDateString("en-IN", { month: "long", timeZone: "Asia/Kolkata" });
}
