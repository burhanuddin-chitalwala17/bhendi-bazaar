-- audience unit 5: the first offer (D5, Q33). A new table, a new column with a default, and a widened CHECK; nothing dropped.
-- CreateTable
CREATE TABLE "FirstOfferRun" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'RUNNING',
    "total" INTEGER NOT NULL,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "day" TEXT NOT NULL,
    "sentToday" INTEGER NOT NULL DEFAULT 0,
    "startedById" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "FirstOfferRun_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FirstOfferRun_state_check" CHECK ("state" IN ('RUNNING', 'DONE')),
    CONSTRAINT "FirstOfferRun_counts_check" CHECK ("total" > 0 AND "sent" >= 0 AND "sent" <= "total" AND "sentToday" >= 0 AND "sentToday" <= 100)
);

-- CreateIndex
CREATE INDEX "FirstOfferRun_orgId_startedAt_idx" ON "FirstOfferRun"("orgId", "startedAt");

-- One running first offer per shop: two Sends cannot start two.
CREATE UNIQUE INDEX "FirstOfferRun_one_running" ON "FirstOfferRun"("orgId") WHERE "state" = 'RUNNING';

-- AddForeignKey
ALTER TABLE "FirstOfferRun" ADD CONSTRAINT "FirstOfferRun_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A send's quick-reply payloads (Q33).
ALTER TABLE "WhatsAppSend" ADD COLUMN "quickReplies" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- The port's purposes gain FIRST_OFFER.
ALTER TABLE "WhatsAppSend" DROP CONSTRAINT "WhatsAppSend_closed_sets_check";
ALTER TABLE "WhatsAppSend" ADD CONSTRAINT "WhatsAppSend_closed_sets_check" CHECK (
    "state" IN ('HELD', 'QUEUED', 'CLAIMED', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'UNCERTAIN', 'SKIPPED')
    AND "purpose" IN ('MARKETING', 'UTILITY', 'FIRST_OFFER')
    AND "language" IN ('EN', 'HI')
    AND "estimatePaise" >= 0 AND ("actualPaise" IS NULL OR "actualPaise" >= 0)
);
