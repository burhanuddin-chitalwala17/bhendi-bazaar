-- video-input D1: a video read for a suggestion, from its reservation to its use. Additive; drops nothing, so a blue-green release can run either side.
-- No foreign keys on purpose: the words are purged and outlive nothing.
-- CreateEnum
CREATE TYPE "VideoReadState" AS ENUM ('WAITING_UPLOAD', 'QUEUED', 'READING', 'DONE', 'FAILED_PASSING', 'FAILED_FINAL');

-- CreateEnum
CREATE TYPE "VideoFailure" AS ENUM ('TOO_DARK', 'NOTHING_SHOWN', 'NOTHING_HEARD', 'UNREADABLE', 'UNAVAILABLE', 'TOO_LARGE');

-- CreateEnum
CREATE TYPE "VideoSeen" AS ENUM ('CLEAR', 'DARK', 'NOTHING_SHOWN');

-- CreateTable
CREATE TABLE "VideoRead" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "askId" TEXT NOT NULL,
    "showToBuyers" BOOLEAN NOT NULL DEFAULT false,
    "mime" TEXT NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "uploadId" TEXT,
    "state" "VideoReadState" NOT NULL DEFAULT 'WAITING_UPLOAD',
    "claimedAt" TIMESTAMPTZ(3),
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "failure" "VideoFailure",
    "writingId" TEXT,
    "text" TEXT,
    "numbers" JSONB,
    "partial" BOOLEAN NOT NULL DEFAULT false,
    "contactHeard" BOOLEAN NOT NULL DEFAULT false,
    "frames" JSONB,
    "seen" "VideoSeen",
    "photoIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "wordsHash" TEXT,
    "shownAssetId" TEXT,
    "usedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3),

    CONSTRAINT "VideoRead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VideoRead_askId_key" ON "VideoRead"("askId");

-- CreateIndex
CREATE INDEX "VideoRead_productId_createdAt_idx" ON "VideoRead"("productId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "VideoRead_state_createdAt_idx" ON "VideoRead"("state", "createdAt");
