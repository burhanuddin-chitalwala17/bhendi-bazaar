-- ai-listing-assist D12, D17: one row per ask for a suggestion (replay on the device's askId, the per-shop product counts),
-- and the moment a product's kept/edited/cleared outcome was counted. Additive; drops nothing, so a blue-green release can run either side.
-- CreateTable
CREATE TABLE "AssistAsk" (
    "id" TEXT NOT NULL,
    "askId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "subjectKey" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "askedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "countedAsNew" BOOLEAN NOT NULL,
    "writingId" TEXT,
    "refusedFor" TEXT,
    "status" TEXT,
    "appliedFields" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "AssistAsk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AssistAsk_askId_key" ON "AssistAsk"("askId");

-- CreateIndex
CREATE INDEX "AssistAsk_orgId_askedAt_idx" ON "AssistAsk"("orgId", "askedAt");

-- CreateIndex
CREATE INDEX "AssistAsk_subjectKey_askedAt_idx" ON "AssistAsk"("subjectKey", "askedAt");

-- AlterTable
ALTER TABLE "ProductMeasure" ADD COLUMN "suggestionOutcomeAt" TIMESTAMPTZ(3);
