import type { PrismaClient } from "@prisma/client";

/** An approved template a send can go in (whatsapp-sending Q14): the port skips a send without one. */
export async function approveTemplate(prisma: PrismaClient, orgId: string, name: string, language = "EN", category = "MARKETING"): Promise<void> {
  await prisma.whatsAppTemplate.upsert({
    where: { orgId_name_language: { orgId, name, language } },
    create: { orgId, name, language, category, status: "APPROVED", content: { header: null, body: "Hi {{CUSTOMER_NAME}}!", footer: null, buttons: [] } },
    update: { status: "APPROVED", category, archivedAt: null },
  });
}

export async function dropTemplates(prisma: PrismaClient, orgId: string, names: string[]): Promise<void> {
  await prisma.whatsAppTemplate.deleteMany({ where: { orgId, name: { in: names } } });
}
