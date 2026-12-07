import { createHmac } from "node:crypto";

const KEY_HEX = /^[0-9a-f]{64}$/i;
const E164 = /^\+[1-9]\d{6,14}$/;

/**
 * The stop marker's only trace of a person (consent-core D6): a keyed hash, since a plain hash of a
 * ten-digit number is reversed by trying them all. The key is never rotated, or old markers stop matching.
 */
function keyed(value: string): string {
  const key = process.env.CONTACT_HASH_KEY?.trim();
  if (!key || !KEY_HEX.test(key)) throw new Error("CONTACT_HASH_KEY is not set to 64 hex characters; stop markers cannot be written or read");
  return createHmac("sha256", Buffer.from(key, "hex")).update(value).digest("hex");
}

export function phoneHash(phoneE164: string): string {
  if (!E164.test(phoneE164)) throw new Error("A stop marker needs the phone in E.164");
  return keyed(phoneE164);
}

/** A person known only by WhatsApp's business-scoped id still leaves a marker, so a phone sync cannot re-add them. */
export function bsuidHash(bsuid: string): string {
  if (!bsuid) throw new Error("A stop marker needs a business-scoped id");
  return keyed(`bsuid:${bsuid}`);
}

export const isE164 = (phone: string) => E164.test(phone);
