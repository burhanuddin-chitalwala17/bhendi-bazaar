-- whatsapp-sending unit 3: a shop's WhatsApp templates (D5). A new table only; nothing is dropped.
CREATE TABLE "WhatsAppTemplate" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "starterKey" TEXT,
    "metaId" TEXT,
    "status" TEXT NOT NULL,
    "rejectionReason" TEXT,
    "createdById" TEXT,
    "submittedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WhatsAppTemplate_orgId_name_language_key" ON "WhatsAppTemplate"("orgId", "name", "language");
CREATE INDEX "WhatsAppTemplate_orgId_status_idx" ON "WhatsAppTemplate"("orgId", "status");

ALTER TABLE "WhatsAppTemplate" ADD CONSTRAINT "WhatsAppTemplate_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WhatsAppTemplate" ADD CONSTRAINT "WhatsAppTemplate_values_check" CHECK (
    "status" IN ('SUBMITTING', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'PAUSED', 'DISABLED')
    AND "language" IN ('EN', 'HI')
    AND "category" IN ('MARKETING', 'UTILITY')
    AND ("rejectionReason" IS NULL OR char_length("rejectionReason") <= 300)
);
