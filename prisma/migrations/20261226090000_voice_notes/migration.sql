-- voice-input D2: a spoken note, from its reservation to its delivery. Additive; drops nothing, so a blue-green release can run either side.
-- No foreign keys on purpose: the words are purged after delivery and outlive nothing.
-- CreateEnum
CREATE TYPE "VoiceBox" AS ENUM ('NOTES', 'CHAT', 'ANSWER');

-- CreateEnum
CREATE TYPE "VoiceNoteState" AS ENUM ('WAITING_UPLOAD', 'QUEUED', 'WRITING', 'DONE', 'FAILED_PASSING', 'FAILED_FINAL', 'REFUSED');

-- CreateEnum
CREATE TYPE "VoiceFailure" AS ENUM ('NOTHING_HEARD', 'TOO_NOISY', 'UNAVAILABLE', 'LIMIT', 'TOO_LARGE');

-- CreateTable
CREATE TABLE "VoiceNote" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "box" "VoiceBox" NOT NULL,
    "factKey" TEXT,
    "mime" TEXT NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "state" "VoiceNoteState" NOT NULL DEFAULT 'WAITING_UPLOAD',
    "claimedAt" TIMESTAMPTZ(3),
    "failure" "VoiceFailure",
    "writingId" TEXT,
    "text" TEXT,
    "numbers" JSONB,
    "partial" BOOLEAN NOT NULL DEFAULT false,
    "contactHeard" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMPTZ(3),

    CONSTRAINT "VoiceNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VoiceNote_productId_box_factKey_state_idx" ON "VoiceNote"("productId", "box", "factKey", "state");

-- CreateIndex
CREATE INDEX "VoiceNote_state_createdAt_idx" ON "VoiceNote"("state", "createdAt");
