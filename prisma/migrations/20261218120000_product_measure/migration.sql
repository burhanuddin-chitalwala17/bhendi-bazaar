-- listing-drafts U9 (D14, ADR-0088): the record the AI listing measures are read from. Additive; drops nothing.
-- No foreign key to "Product" on purpose: removing a draft keeps its record (Q3).

-- CreateEnum
CREATE TYPE "MeasureMadeAs" AS ENUM ('FORM', 'COPY', 'TEAM', 'CHAT', 'BULK', 'SPREADSHEET', 'MARKETPLACE', 'BEFORE_DRAFTS');

-- CreateTable
CREATE TABLE "ProductMeasure" (
    "productId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "madeAs" "MeasureMadeAs" NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "qualifiedAt" TIMESTAMPTZ(3),
    "putOnSaleAt" TIMESTAMPTZ(3),
    "removedAt" TIMESTAMPTZ(3),
    "activeSeconds" INTEGER NOT NULL DEFAULT 0,
    "assistantWaitMs" INTEGER NOT NULL DEFAULT 0,
    "suggestionAsked" BOOLEAN NOT NULL DEFAULT false,
    "suggestionApplied" BOOLEAN NOT NULL DEFAULT false,
    "suggestedKept" INTEGER NOT NULL DEFAULT 0,
    "suggestedEdited" INTEGER NOT NULL DEFAULT 0,
    "suggestedCleared" INTEGER NOT NULL DEFAULT 0,
    "questionsAsked" INTEGER,
    "answeredByShop" INTEGER,
    "answeredByCopy" INTEGER,
    "answeredByAssistant" INTEGER,

    CONSTRAINT "ProductMeasure_pkey" PRIMARY KEY ("productId")
);

-- CreateIndex
CREATE INDEX "ProductMeasure_orgId_startedAt_idx" ON "ProductMeasure"("orgId", "startedAt");
