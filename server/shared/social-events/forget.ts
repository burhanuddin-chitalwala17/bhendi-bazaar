/**
 * A person Meta asked us to forget (meta-foundation R7, D7). Each domain holding what a platform
 * user wrote or is (inbox, audience) registers a forgetter when the worker starts; channels runs
 * them all for a request and imports none.
 */

export interface Forgetter {
  name: string;
  /** Deletes everything this domain holds for the platform's user id, in every shop. Idempotent. */
  forget(platform: "instagram" | "whatsapp", platformUserId: string): Promise<void>;
}

const forgetters: Forgetter[] = [];

export function registerForgetter(forgetter: Forgetter): void {
  if (forgetters.some((existing) => existing.name === forgetter.name)) throw new Error(`Forgetter "${forgetter.name}" is registered twice`);
  forgetters.push(forgetter);
}

export function allForgetters(): readonly Forgetter[] {
  return forgetters;
}

/** How a person who writes to us names themself: an Instagram username, or a WhatsApp number in E.164. */
export type PersonContact = { platform: "instagram"; handle: string } | { platform: "whatsapp"; phoneE164: string };

/**
 * Finds the platform's ids for a person who wrote to us directly (privacy policy §8), so the forgetters
 * can run for them. A domain that saw the person register one; channels asks them all and imports none.
 */
export interface PersonFinder {
  name: string;
  find(contact: PersonContact): Promise<string[]>;
}

const finders: PersonFinder[] = [];

export function registerPersonFinder(finder: PersonFinder): void {
  if (finders.some((existing) => existing.name === finder.name)) throw new Error(`Person finder "${finder.name}" is registered twice`);
  finders.push(finder);
}

export function allPersonFinders(): readonly PersonFinder[] {
  return finders;
}

/** Test seam. */
export function resetForgetters(): void {
  forgetters.length = 0;
  finders.length = 0;
}
