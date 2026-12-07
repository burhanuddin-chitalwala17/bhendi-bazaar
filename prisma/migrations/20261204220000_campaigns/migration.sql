-- whatsapp-campaigns unit 1: a campaign and the recipients it was confirmed for (D1). New tables only; nothing is dropped.
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "templateId" TEXT,
    "values" JSONB NOT NULL DEFAULT '{}',
    "productIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "listId" TEXT,
    "state" TEXT NOT NULL DEFAULT 'DRAFT',
    "scheduledAt" TIMESTAMP(3),
    "confirmedCount" INTEGER,
    "estimatePaise" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "scheduledById" TEXT,
    "startedById" TEXT,
    "stoppedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Campaign_orgId_state_scheduledAt_idx" ON "Campaign"("orgId", "state", "scheduledAt");

ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_values_check" CHECK (
    "state" IN ('DRAFT', 'SCHEDULED', 'SENDING', 'STOPPED', 'DONE', 'LATE', 'CANCELLED')
    AND cardinality("productIds") <= 30
    AND ("confirmedCount" IS NULL OR "confirmedCount" >= 0)
    AND ("estimatePaise" IS NULL OR "estimatePaise" >= 0)
    AND ("state" <> 'SCHEDULED' OR "scheduledAt" IS NOT NULL)
);

CREATE TABLE "CampaignRecipient" (
    "campaignId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "sendId" TEXT,

    CONSTRAINT "CampaignRecipient_pkey" PRIMARY KEY ("campaignId", "contactId")
);

CREATE INDEX "CampaignRecipient_campaignId_state_idx" ON "CampaignRecipient"("campaignId", "state");

ALTER TABLE "CampaignRecipient" ADD CONSTRAINT "CampaignRecipient_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CampaignRecipient" ADD CONSTRAINT "CampaignRecipient_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignRecipient" ADD CONSTRAINT "CampaignRecipient_state_check" CHECK (
    "state" IN ('PENDING', 'SENT', 'SKIPPED', 'FAILED', 'NOT_SENT')
);
