import { z } from "zod";

/** A list is a saved filter counted live, or the contacts a shop picked (audience D4, Q17, Q21). */
export const CONTACT_LIST_KIND = { FILTER: "FILTER", PICKED: "PICKED" } as const;
export type ContactListKind = (typeof CONTACT_LIST_KIND)[keyof typeof CONTACT_LIST_KIND];

/** A picked list, or "all matching", holds at most this many at once (D4). */
export const MAX_PICKED = 5_000;
export const MAX_ORDERED_WITHIN_DAYS = 3_650;

/**
 * A filter's conditions, combined with AND; "opted in on WhatsApp" is always applied (Q17). "From file"
 * names one of the shop's files (Q30).
 */
export const listFilterSchema = z
  .object({
    categoryIds: z.array(z.string().min(1).max(64)).max(50).default([]),
    wishlisted: z.boolean().default(false),
    orderedWithinDays: z.number().int().min(1).max(MAX_ORDERED_WITHIN_DAYS).nullable().default(null),
    importId: z.string().min(1).max(64).nullable().default(null),
  })
  .strict();
export type ListFilter = z.infer<typeof listFilterSchema>;

export const hasCondition = (f: ListFilter) => f.categoryIds.length > 0 || f.wishlisted || f.orderedWithinDays !== null || f.importId !== null;

/** People a domain knows as buyers or wishers, by the only keys a contact shares with them. */
export interface PersonKeys {
  phones: string[];
  emails: string[];
}

export interface ContactListDTO {
  id: string;
  name: string;
  kind: ContactListKind;
  filter: ListFilter | null;
  /** Members opted in on WhatsApp now: the only ones ever counted or sent to (R5). */
  optedIn: number;
  /** Everyone a picked list holds; null for a filter list, which holds no one. */
  picked: number | null;
}

/** What a selection is: the ticked ids, or everyone under the page's chip and search (D4). */
export type ListSelection = { contactIds: string[] } | { chip: string; q?: string };

/** A list as a campaign reviews it (whatsapp-campaigns D2): the ids that may get it now, and the rest by why not. */
export interface ListReach {
  mayReceive: string[];
  notOptedIn: number;
  stopped: number;
}
