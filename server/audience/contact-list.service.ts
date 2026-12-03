import type { Prisma } from "@prisma/client";

import { shopBuyersService } from "@server/checkout/shop-buyers.service";
import { NotFoundError } from "@server/shared/domain-error";
import { wishlistService } from "@server/wishlist/wishlist.service";
import { isAudienceChip } from "./audience-view.types";
import { contactListRepository } from "./contact-list.repository";
import {
  CONTACT_LIST_KIND,
  listFilterSchema,
  MAX_PICKED,
  type ContactListDTO,
  type ContactListKind,
  type ListFilter,
  type ListReach,
  type ListSelection,
  type PersonKeys,
} from "./contact-list.types";
import { CONSENT_CHANNEL, CONSENT_STATE } from "./consent.types";
import { audienceWhere, contactRepository } from "./contact.repository";

const LIST_NOT_FOUND = "List not found";
const DAY_MS = 86_400_000;

/** Q17: every list counts and sends only to the shop's contacts opted in on WhatsApp, read now. */
const optedIn = (orgId: string): Prisma.ContactWhereInput => ({
  orgId,
  consents: { some: { sender: orgId, channel: CONSENT_CHANNEL.WHATSAPP, state: CONSENT_STATE.OPTED_IN } },
});

// A contact's email is stored as typed; the other domains hand theirs over lower-cased.
const byKeys = (keys: PersonKeys): Prisma.ContactWhereInput => ({
  OR: [{ phoneE164: { in: keys.phones } }, { email: { in: keys.emails, mode: "insensitive" } }],
});

/**
 * A filter's conditions, composed from checkout's buyers and wishlist's savers through their public reads
 * (D4, Q29): a contact meets one when its number or email is among theirs.
 */
async function filterWhere(orgId: string, filter: ListFilter, now: Date): Promise<Prisma.ContactWhereInput[]> {
  const parts: Prisma.ContactWhereInput[] = [];
  if (filter.categoryIds.length > 0) parts.push(byKeys(await shopBuyersService.keys(orgId, { categoryIds: filter.categoryIds })));
  if (filter.orderedWithinDays !== null) {
    parts.push(byKeys(await shopBuyersService.keys(orgId, { since: new Date(now.getTime() - filter.orderedWithinDays * DAY_MS) })));
  }
  if (filter.wishlisted) parts.push(byKeys(await wishlistService.saverKeys(orgId)));
  // Contacts are the shop's (optedIn), so another shop's file names no one here.
  if (filter.importId) parts.push({ importMemberships: { some: { importId: filter.importId } } });
  return parts;
}

async function membersWhere(orgId: string, list: { id: string; kind: string; filter: unknown }, now: Date): Promise<Prisma.ContactWhereInput> {
  if (list.kind === CONTACT_LIST_KIND.PICKED) return { AND: [optedIn(orgId), { listMemberships: { some: { listId: list.id } } }] };
  return { AND: [optedIn(orgId), ...(await filterWhere(orgId, listFilterSchema.parse(list.filter), now))] };
}

/** "All matching" is the page's own chip and search, resolved here, never sent as ids (D4). */
async function resolve(orgId: string, selection: ListSelection): Promise<string[]> {
  if ("contactIds" in selection) return [...new Set(selection.contactIds)].slice(0, MAX_PICKED);
  if (!isAudienceChip(selection.chip)) return [];
  return contactRepository.idsWhere(audienceWhere(orgId, selection.chip, selection.q), MAX_PICKED);
}

/** A shop's named lists (social-selling/audience R5, D4, Q17, Q21). */
export const contactListService = {
  /** The live count while a filter is being made: "38 opted in" (ux.md journey 4). */
  async countFilter(orgId: string, filter: ListFilter, now = new Date()): Promise<number> {
    return contactRepository.countWhere({ AND: [optedIn(orgId), ...(await filterWhere(orgId, filter, now))] });
  },

  async lists(orgId: string, now = new Date()): Promise<ContactListDTO[]> {
    const rows = await contactListRepository.listFor(orgId);
    return Promise.all(
      rows.map(async (row) => {
        const kind = row.kind as ContactListKind;
        return {
          id: row.id,
          name: row.name,
          kind,
          filter: kind === CONTACT_LIST_KIND.FILTER ? listFilterSchema.parse(row.filter) : null,
          optedIn: await contactRepository.countWhere(await membersWhere(orgId, row, now)),
          picked: kind === CONTACT_LIST_KIND.PICKED ? row._count.members : null,
        };
      }),
    );
  },

  /** Names only, for Add to list: no counting on the Audience page. */
  async pickedLists(orgId: string): Promise<{ id: string; name: string }[]> {
    return contactListRepository.pickedNames(orgId);
  },

  async createFilter(orgId: string, name: string, filter: ListFilter): Promise<{ id: string; optedIn: number }> {
    const id = await contactListRepository.createFilter(orgId, name, filter);
    return { id, optedIn: await this.countFilter(orgId, filter) };
  },

  /** "New list from these" (A7): saves the shop's own picked contacts; answers "4 opted in of 12". */
  async createPicked(orgId: string, name: string, selection: ListSelection): Promise<{ id: string; optedIn: number; picked: number }> {
    const id = await contactListRepository.createPicked(orgId, name, await resolve(orgId, selection));
    return { id, ...(await this.countPicked(orgId, id)) };
  },

  /** "Add to list": only to the shop's own picked list. */
  async addToList(orgId: string, listId: string, selection: ListSelection): Promise<{ optedIn: number; picked: number }> {
    if (!(await contactListRepository.addMembers(orgId, listId, await resolve(orgId, selection)))) throw new NotFoundError(LIST_NOT_FOUND);
    return this.countPicked(orgId, listId);
  },

  async countPicked(orgId: string, listId: string): Promise<{ optedIn: number; picked: number }> {
    const [optedInCount, picked] = await Promise.all([
      contactRepository.countWhere({ AND: [optedIn(orgId), { listMemberships: { some: { listId } } }] }),
      contactRepository.countWhere({ orgId, listMemberships: { some: { listId } } }),
    ]);
    return { optedIn: optedInCount, picked };
  },

  /**
   * Campaigns' one read of a list (whatsapp-campaigns D2): the members opted in on WhatsApp at this
   * moment, so a list counted Monday and sent Friday is read again Friday. Each send still asks `may`.
   */
  async listMembersMayReceive(orgId: string, listId: string, now = new Date()): Promise<string[]> {
    const list = await contactListRepository.findFor(orgId, listId);
    if (!list) throw new NotFoundError(LIST_NOT_FOUND);
    return contactRepository.idsWhere(await membersWhere(orgId, list, now));
  },

  /**
   * A campaign's review of a list (whatsapp-campaigns D2, R2): who may get it now and how many of the rest are
   * not opted in or stopped. A filter list holds only the opted in (Q17), so only a picked list has a rest.
   */
  async listReach(orgId: string, listId: string, now = new Date()): Promise<ListReach> {
    const list = await contactListRepository.findFor(orgId, listId);
    if (!list) throw new NotFoundError(LIST_NOT_FOUND);
    const mayReceive = await contactRepository.idsWhere(await membersWhere(orgId, list, now));
    if (list.kind !== CONTACT_LIST_KIND.PICKED) return { mayReceive, notOptedIn: 0, stopped: 0 };
    const picked = { orgId, listMemberships: { some: { listId } } };
    const [all, stopped] = await Promise.all([
      contactRepository.countWhere(picked),
      contactRepository.countWhere({
        ...picked,
        consents: { some: { sender: orgId, channel: CONSENT_CHANNEL.WHATSAPP, state: CONSENT_STATE.STOPPED } },
      }),
    ]);
    return { mayReceive, stopped, notOptedIn: Math.max(all - mayReceive.length - stopped, 0) };
  },
};
