/** The first offer's two buttons (consent-core D5, Q11); the keyword sink reads them back (D3). */
export const FIRST_OFFER_ANSWER = {
  YES: "YES",
  STOP: "STOP",
} as const;
export type FirstOfferAnswer = (typeof FIRST_OFFER_ANSWER)[keyof typeof FIRST_OFFER_ANSWER];

const PREFIX = "FO_";
const PAYLOAD = /^FO_(YES|STOP):(\S+)$/;

export function firstOfferPayload(answer: FirstOfferAnswer, contactId: string): string {
  return `${PREFIX}${answer}:${contactId}`;
}

/** Exact payloads only: anything a buyer typed is a chat, never a button press. */
export function parseFirstOfferPayload(payload: string): { answer: FirstOfferAnswer; contactId: string } | null {
  const match = PAYLOAD.exec(payload);
  return match ? { answer: match[1] as FirstOfferAnswer, contactId: match[2] } : null;
}

/** The template's quick replies in the starter's order: Yes, then Stop (Q33). */
export function firstOfferQuickReplies(contactId: string): string[] {
  return [firstOfferPayload(FIRST_OFFER_ANSWER.YES, contactId), firstOfferPayload(FIRST_OFFER_ANSWER.STOP, contactId)];
}

/** India has no daylight saving, so IST is a fixed offset. */
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 3600 * 1000;
/** The hour, IST, a run picks up on its next day: messages land in the morning, not at midnight. */
const MORNING_HOUR = 10;

/** The IST day `now` falls in, "YYYY-MM-DD": the first offer's daily count is kept per it. */
export function istDay(now: Date): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The next IST day's morning after `now`. */
export function nextIstMorning(now: Date): Date {
  const dayStart = Date.parse(`${istDay(now)}T00:00:00Z`) - IST_OFFSET_MS;
  return new Date(dayStart + DAY_MS + MORNING_HOUR * 3600 * 1000);
}

/** The IST day the last of `count` goes at `perDay` a day, today's `sentToday` already gone. */
export function doneByDay(now: Date, count: number, perDay: number, sentToday = 0): string | null {
  if (count <= 0) return null;
  const leftToday = Math.max(perDay - sentToday, 0);
  const later = Math.max(count - leftToday, 0);
  const days = Math.ceil(later / perDay);
  return istDay(new Date(now.getTime() + days * DAY_MS));
}
