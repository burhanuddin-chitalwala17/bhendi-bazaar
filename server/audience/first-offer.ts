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
