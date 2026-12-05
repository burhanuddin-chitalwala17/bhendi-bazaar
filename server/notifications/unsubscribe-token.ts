import { createHmac, timingSafeEqual } from "node:crypto";

import { CONSENT_CHANNEL, type Sender } from "@server/audience/consent.types";

/** What a marketing email's unsubscribe link names (hub-marketing D3): whose email consent it withdraws. */
export interface UnsubscribeClaim {
  sender: Sender;
  contactId: string;
  channel: typeof CONSENT_CHANNEL.EMAIL;
  issuedAt: number;
}

interface Wire {
  s: string;
  c: string;
  ch: string;
  i: number;
}

function key(): Buffer {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is not set; an unsubscribe link cannot be signed");
  // Purpose-bound, so this signature can never stand in for anything else we sign.
  return createHmac("sha256", secret).update("marketing-unsubscribe:v1").digest();
}

const sign = (body: string) => createHmac("sha256", key()).update(body).digest("base64url");

export function signUnsubscribe(input: { sender: Sender; contactId: string }, now = Date.now()): string {
  const wire: Wire = { s: input.sender, c: input.contactId, ch: CONSENT_CHANNEL.EMAIL, i: now };
  const body = Buffer.from(JSON.stringify(wire)).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** Null for anything we did not sign as it stands. It never expires: a buyer's way out keeps working. */
export function readUnsubscribe(token: string): UnsubscribeClaim | null {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  let wire: Partial<Wire>;
  try {
    wire = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<Wire>;
  } catch {
    return null;
  }
  if (typeof wire.s !== "string" || typeof wire.c !== "string" || wire.ch !== CONSENT_CHANNEL.EMAIL || typeof wire.i !== "number") return null;
  return { sender: wire.s, contactId: wire.c, channel: CONSENT_CHANNEL.EMAIL, issuedAt: wire.i };
}
