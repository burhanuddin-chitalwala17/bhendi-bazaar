-- ai-listing-assist D2 (ADR-0089): the writing port's ledger. Additive; drops nothing.
-- CreateEnum
CREATE TYPE "WritingState" AS ENUM ('RESERVED', 'DONE', 'PARTLY_DROPPED', 'DROPPED', 'REFUSED', 'FAILED', 'UNKNOWN');

-- CreateTable
CREATE TABLE "Writing" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "subjectKey" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "modelId" TEXT,
    "tier" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "state" "WritingState" NOT NULL DEFAULT 'RESERVED',
    "reservedPaise" INTEGER NOT NULL,
    "costMicroUsd" INTEGER,
    "costPaise" INTEGER,
    "rateDay" DATE,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "thinkingTokens" INTEGER,
    "reply" JSONB,
    "droppedFields" TEXT[],
    "contactStripped" BOOLEAN NOT NULL DEFAULT false,
    "latencyMs" INTEGER,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMP(3),

    CONSTRAINT "Writing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Writing_idempotencyKey_key" ON "Writing"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Writing_orgId_createdAt_idx" ON "Writing"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "Writing_purpose_createdAt_idx" ON "Writing"("purpose", "createdAt");

-- CreateIndex
CREATE INDEX "Writing_createdAt_idx" ON "Writing"("createdAt");

