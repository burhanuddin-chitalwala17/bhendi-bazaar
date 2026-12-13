import type { Prisma } from "@prisma/client";

import { prisma } from "@server/shared/prisma";
import { TEMPLATE_STATUS, type MessageCategory, type TemplateStatus } from "./campaigns.types";

type Db = Prisma.TransactionClient | typeof prisma;

const SELECT = {
  id: true,
  orgId: true,
  name: true,
  language: true,
  category: true,
  content: true,
  starterKey: true,
  metaId: true,
  status: true,
  rejectionReason: true,
  submittedAt: true,
  archivedAt: true,
} as const;
export type WhatsAppTemplateRow = Prisma.WhatsAppTemplateGetPayload<{ select: typeof SELECT }>;

/** What Meta last said of a template: each field only when Meta said it. */
export interface MetaVerdict {
  metaId?: string;
  status?: TemplateStatus;
  category?: MessageCategory;
  rejectionReason?: string | null;
}

/** The one way to reach `WhatsAppTemplate` (ADR-0003). */
export const whatsAppTemplateRepository = {
  async list(orgId: string, db: Db = prisma): Promise<WhatsAppTemplateRow[]> {
    return db.whatsAppTemplate.findMany({ where: { orgId }, orderBy: [{ name: "asc" }, { language: "asc" }], select: SELECT });
  },

  async find(orgId: string, id: string, db: Db = prisma): Promise<WhatsAppTemplateRow | null> {
    return db.whatsAppTemplate.findFirst({ where: { id, orgId }, select: SELECT });
  },

  /** The first approved, live template of that name in the languages given, in their order (R7). */
  async approved(orgId: string, name: string, languages: readonly string[], db: Db = prisma): Promise<WhatsAppTemplateRow | null> {
    const rows = await db.whatsAppTemplate.findMany({
      where: { orgId, name, language: { in: [...languages] }, status: TEMPLATE_STATUS.APPROVED, archivedAt: null },
      select: SELECT,
    });
    return languages.map((l) => rows.find((r) => r.language === l)).find((r) => r !== undefined) ?? null;
  },

  /** A new template, SUBMITTING. The unique (shop, name, language) makes a second submission of one fail here, before Meta. */
  async create(
    data: { orgId: string; name: string; language: string; category: MessageCategory; content: Prisma.InputJsonObject; starterKey: string | null; createdById: string | null },
    db: Db = prisma,
  ): Promise<WhatsAppTemplateRow> {
    return db.whatsAppTemplate.create({ data: { ...data, status: TEMPLATE_STATUS.SUBMITTING, submittedAt: new Date() }, select: SELECT });
  },

  /** A template Meta already holds that we have no row for (a lost answer, a starter made before): kept as Meta has it. */
  async adopt(
    data: { orgId: string; name: string; language: string; category: MessageCategory; content: Prisma.InputJsonObject; starterKey: string | null; metaId: string; status: TemplateStatus; rejectionReason: string | null },
    db: Db = prisma,
  ): Promise<void> {
    await db.whatsAppTemplate.upsert({
      where: { orgId_name_language: { orgId: data.orgId, name: data.name, language: data.language } },
      create: { ...data, submittedAt: new Date() },
      update: { metaId: data.metaId, status: data.status, category: data.category, rejectionReason: data.rejectionReason },
    });
  },

  /** Meta's verdict on one of the shop's templates. */
  async verdict(orgId: string, id: string, verdict: MetaVerdict, db: Db = prisma): Promise<void> {
    await db.whatsAppTemplate.updateMany({ where: { id, orgId }, data: verdict });
  },

  /** A status fact names Meta's id; only the shop that owns the connection's rows move. */
  async verdictByMetaId(orgId: string, metaId: string, verdict: MetaVerdict, db: Db = prisma): Promise<number> {
    const { count } = await db.whatsAppTemplate.updateMany({ where: { orgId, metaId }, data: verdict });
    return count;
  },

  /** False when it was already archived. */
  async archive(orgId: string, id: string, at: Date, db: Db = prisma): Promise<boolean> {
    const { count } = await db.whatsAppTemplate.updateMany({ where: { id, orgId, archivedAt: null }, data: { archivedAt: at } });
    return count === 1;
  },

  /** Submissions whose answer was lost long enough ago that the look may submit them again. */
  async stuck(orgId: string, before: Date, db: Db = prisma): Promise<WhatsAppTemplateRow[]> {
    return db.whatsAppTemplate.findMany({ where: { orgId, status: TEMPLATE_STATUS.SUBMITTING, metaId: null, submittedAt: { lt: before }, archivedAt: null }, select: SELECT });
  },

  /** Claims a stuck submission for one more try; false when another look took it. */
  async reclaim(orgId: string, id: string, submittedAt: Date | null, db: Db = prisma): Promise<boolean> {
    const { count } = await db.whatsAppTemplate.updateMany({ where: { id, orgId, metaId: null, submittedAt }, data: { submittedAt: new Date() } });
    return count === 1;
  },
};
