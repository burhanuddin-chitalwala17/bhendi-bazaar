-- bulk-photo-drop U1 (D1): the batch, its photos, groups and answers. Additive; drops nothing.
-- One open batch per shop is a database fact: a partial unique index (Prisma cannot express it, so it is migration only).

-- CreateEnum
CREATE TYPE "ListingBatchState" AS ENUM ('UPLOADING', 'SORTING', 'GROUPED', 'MAKING', 'QUEUE', 'FINISHED', 'CLOSED');

-- CreateEnum
CREATE TYPE "BatchPhotoState" AS ENUM ('WAITING', 'UPLOADED', 'FAILED');

-- CreateEnum
CREATE TYPE "GroupSuggestion" AS ENUM ('WAITING', 'WRITING', 'DONE', 'FAILED', 'NONE');

-- CreateEnum
CREATE TYPE "BatchAnswerKind" AS ENUM ('APPLY', 'SKIP');

-- CreateTable
CREATE TABLE "ListingBatch" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "state" "ListingBatchState" NOT NULL DEFAULT 'UPLOADING',
    "version" INTEGER NOT NULL DEFAULT 1,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sortRequestedAt" TIMESTAMPTZ(3),
    "sortStartedAt" TIMESTAMPTZ(3),
    "sortAttempts" INTEGER NOT NULL DEFAULT 0,
    "sortFailedReason" TEXT,
    "activeSeconds" INTEGER NOT NULL DEFAULT 0,
    "photosPicked" INTEGER NOT NULL DEFAULT 0,
    "closeRequestedAt" TIMESTAMPTZ(3),
    "closedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ListingBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingBatchPhoto" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "clientKey" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "contentHash" TEXT,
    "assetId" TEXT,
    "state" "BatchPhotoState" NOT NULL DEFAULT 'WAITING',

    CONSTRAINT "ListingBatchPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingBatchGroup" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "notSure" BOOLEAN NOT NULL DEFAULT false,
    "familyKey" TEXT,
    "colours" JSONB NOT NULL DEFAULT '{}',
    "photoAssetIds" TEXT[],
    "productId" TEXT,
    "suggestion" "GroupSuggestion" NOT NULL DEFAULT 'WAITING',
    "suggestionReason" TEXT,
    "suggestAttempts" INTEGER NOT NULL DEFAULT 0,
    "suggestionQueuedAt" TIMESTAMPTZ(3),
    "suggestionStartedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ListingBatchGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingBatchAnswer" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "kind" "BatchAnswerKind" NOT NULL,
    "factKey" TEXT NOT NULL,
    "answer" JSONB,
    "products" JSONB NOT NULL DEFAULT '[]',
    "undoneAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListingBatchAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ListingBatch_orgId_startedAt_idx" ON "ListingBatch"("orgId", "startedAt");

-- CreateIndex
CREATE INDEX "ListingBatchPhoto_batchId_position_idx" ON "ListingBatchPhoto"("batchId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ListingBatchPhoto_batchId_clientKey_key" ON "ListingBatchPhoto"("batchId", "clientKey");

-- CreateIndex
CREATE INDEX "ListingBatchGroup_productId_idx" ON "ListingBatchGroup"("productId");

-- CreateIndex
CREATE INDEX "ListingBatchGroup_batchId_position_idx" ON "ListingBatchGroup"("batchId", "position");

-- CreateIndex
CREATE INDEX "ListingBatchAnswer_batchId_createdAt_idx" ON "ListingBatchAnswer"("batchId", "createdAt");

-- AddForeignKey
ALTER TABLE "ListingBatch" ADD CONSTRAINT "ListingBatch_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingBatchPhoto" ADD CONSTRAINT "ListingBatchPhoto_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ListingBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingBatchGroup" ADD CONSTRAINT "ListingBatchGroup_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ListingBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingBatchAnswer" ADD CONSTRAINT "ListingBatchAnswer_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ListingBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- CreateIndex
CREATE UNIQUE INDEX "ListingBatch_one_open_per_org" ON "ListingBatch"("orgId") WHERE "closedAt" IS NULL AND "state" <> 'FINISHED';
