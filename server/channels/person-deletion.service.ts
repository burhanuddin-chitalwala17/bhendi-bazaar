import { normalizePhone } from "@server/shared/phone";
import { allForgetters, allPersonFinders, type PersonContact } from "@server/shared/social-events/forget";

/**
 * A person who wrote to us asking to be deleted (privacy policy §8): the forgetters a Meta request runs, for
 * every id the finders know them by. Run by `scripts/forget-person.ts`; Meta's own requests stay in meta-callbacks.
 */
export const personDeletion = {
  /** The ids a person is known by: what the finders saw, and on WhatsApp the number itself (inbox-whatsapp D1). */
  async idsOf(contact: PersonContact): Promise<{ found: number; ids: string[] }> {
    const found = new Set<string>();
    for (const finder of allPersonFinders()) for (const id of await finder.find(contact)) found.add(id);
    const ids = new Set(found);
    if (contact.platform === "whatsapp") ids.add(contact.phoneE164);
    return { found: found.size, ids: [...ids] };
  },

  async forgetByContact(contact: PersonContact): Promise<{ found: number; ids: number }> {
    const { found, ids } = await this.idsOf(contact);
    for (const id of ids) for (const forgetter of allForgetters()) await forgetter.forget(contact.platform, id);
    return { found, ids: ids.length };
  },
};

/** What the owner typed, as a contact: a username, or a number read as Indian unless it starts with its own +code. */
export function contactFromArgs(args: readonly string[]): PersonContact | null {
  const [flag, value] = args;
  if (flag === "--instagram" && value && /^@?[A-Za-z0-9._]{1,30}$/.test(value)) return { platform: "instagram", handle: value.replace(/^@/, "") };
  const phoneE164 = flag === "--whatsapp" && value ? normalizePhone(value) : null;
  return phoneE164 ? { platform: "whatsapp", phoneE164 } : null;
}
