import { Prisma } from "@prisma/client";

import { prisma, toJsonColumn } from "@server/shared/prisma";
import { CONTACT_LIST_KIND, type ListFilter } from "./contact-list.types";

type Db = Prisma.TransactionClient | typeof prisma;

const LIST = { id: true, name: true, kind: true, filter: true } as const;

/**
 * Picked members are the shop's own contacts only (R1): ids of another shop's contacts, or none, are
 * dropped in the same statement that inserts the rest; a contact already held is kept once.
 */
async function insertMembers(db: Db, orgId: string, listId: string, contactIds: string[]): Promise<number> {
  if (contactIds.length === 0) return 0;
  return db.$executeRaw`
    INSERT INTO "ContactListMember" ("listId", "contactId")
    SELECT ${listId}, c."id" FROM "Contact" c WHERE c."orgId" = ${orgId} AND c."id" = ANY(${contactIds}::text[])
    ON CONFLICT DO NOTHING`;
}

/** The one repository of `ContactList` and its `ContactListMember`s (ADR-0003). */
export const contactListRepository = {
  async listFor(orgId: string) {
    return prisma.contactList.findMany({
      where: { orgId },
      select: { ...LIST, _count: { select: { members: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
  },

  async pickedNames(orgId: string) {
    return prisma.contactList.findMany({ where: { orgId, kind: CONTACT_LIST_KIND.PICKED }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  },

  async findFor(orgId: string, listId: string) {
    return prisma.contactList.findFirst({ where: { id: listId, orgId }, select: LIST });
  },

  async createFilter(orgId: string, name: string, filter: ListFilter): Promise<string> {
    const { id } = await prisma.contactList.create({
      data: { orgId, name, kind: CONTACT_LIST_KIND.FILTER, filter: toJsonColumn(filter) },
      select: { id: true },
    });
    return id;
  },

  /** A picked list and its members in one transaction: a list never exists half-filled. */
  async createPicked(orgId: string, name: string, contactIds: string[]): Promise<string> {
    return prisma.$transaction(async (tx) => {
      const { id } = await tx.contactList.create({ data: { orgId, name, kind: CONTACT_LIST_KIND.PICKED }, select: { id: true } });
      await insertMembers(tx, orgId, id, contactIds);
      return id;
    });
  },

  /** Adds to the shop's own picked list; false when there is no such list. The version moves only on a change. */
  async addMembers(orgId: string, listId: string, contactIds: string[]): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const { count } = await tx.contactList.updateMany({ where: { id: listId, orgId, kind: CONTACT_LIST_KIND.PICKED }, data: { updatedAt: new Date() } });
      if (count !== 1) return false;
      const added = await insertMembers(tx, orgId, listId, contactIds);
      if (added > 0) await tx.contactList.update({ where: { id: listId }, data: { version: { increment: 1 } } });
      return true;
    });
  },
};
