import type { Prisma } from "@prisma/client";

import { prisma } from "@server/shared/prisma";
import { IMPORT_STATE, type ContactImportDTO, type ImportRow } from "./contact-import.types";

type Db = Prisma.TransactionClient | typeof prisma;

/** The one way to reach `ContactImport` and `ContactImportMember` (ADR-0003). */
export const contactImportRepository = {
  async create(
    tx: Prisma.TransactionClient,
    data: { orgId: string; filename: string; rows: ImportRow[]; total: number; skipped: number },
  ): Promise<{ id: string }> {
    return tx.contactImport.create({
      data: { orgId: data.orgId, filename: data.filename, rows: data.rows, total: data.total, valid: data.rows.length, skipped: data.skipped },
      select: { id: true },
    });
  },

  /** A queued file of the shop's; null when done, or not the shop's. */
  async queued(orgId: string, id: string): Promise<{ rows: Prisma.JsonValue } | null> {
    return prisma.contactImport.findFirst({ where: { id, orgId, state: IMPORT_STATE.QUEUED }, select: { rows: true } });
  },

  async addMembers(importId: string, contactIds: string[], db: Db = prisma): Promise<void> {
    await db.contactImportMember.createMany({ data: contactIds.map((contactId) => ({ importId, contactId })), skipDuplicates: true });
  },

  /** Done once: the rows go, and `added` is who it named, so a replay recounts nothing. */
  async finish(orgId: string, id: string, at: Date): Promise<void> {
    const added = await prisma.contactImportMember.count({ where: { importId: id } });
    await prisma.contactImport.updateMany({ where: { id, orgId, state: IMPORT_STATE.QUEUED }, data: { state: IMPORT_STATE.DONE, rows: [], added, finishedAt: at } });
  },

  /** The shop's files, newest first, for "From file" (Q30). */
  async forOrg(orgId: string): Promise<ContactImportDTO[]> {
    return prisma.contactImport.findMany({ where: { orgId }, select: { id: true, filename: true, valid: true }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 100 });
  },
};
