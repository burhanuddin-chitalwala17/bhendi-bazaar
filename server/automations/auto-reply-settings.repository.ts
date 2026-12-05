import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";

/** The one way to reach `AutoReplySettings` (ADR-0003). */

const SELECT = { enabled: true, greetingEn: true, greetingHi: true, parts: true, starterQuestions: true, version: true } as const;
export type AutoReplySettingsRow = Prisma.AutoReplySettingsGetPayload<{ select: typeof SELECT }>;

export interface AutoReplySettingsWrite {
  enabled?: boolean;
  greetingEn?: string | null;
  greetingHi?: string | null;
  parts?: Prisma.InputJsonObject;
  starterQuestions?: string[];
}

export const autoReplySettingsRepository = {
  async find(orgId: string): Promise<AutoReplySettingsRow | null> {
    return prisma.autoReplySettings.findUnique({ where: { orgId }, select: SELECT });
  },

  async findIn(tx: Prisma.TransactionClient, orgId: string): Promise<AutoReplySettingsRow | null> {
    return tx.autoReplySettings.findUnique({ where: { orgId }, select: SELECT });
  },

  /** Compare-and-set on the version the editor saw; null when another save got there first. Version 0 with no row creates it. */
  async save(tx: Prisma.TransactionClient, orgId: string, version: number, fields: AutoReplySettingsWrite): Promise<AutoReplySettingsRow | null> {
    if (version === 0) {
      const created = await tx.autoReplySettings.createManyAndReturn({ data: [{ orgId, ...fields, version: 1 }], skipDuplicates: true, select: SELECT });
      if (created[0]) return created[0];
    }
    const moved = await tx.autoReplySettings.updateMany({ where: { orgId, version }, data: { ...fields, version: { increment: 1 } } });
    return moved.count === 1 ? tx.autoReplySettings.findUnique({ where: { orgId }, select: SELECT }) : null;
  },
};
