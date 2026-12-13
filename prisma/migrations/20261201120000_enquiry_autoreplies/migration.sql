-- social-selling/enquiry-autoreplies unit 1: a shop's automatic-reply settings and the greeting waiting out its
-- delay (D1, D3). Additive: two new tables. Nothing dropped.
-- CreateTable
CREATE TABLE "AutoReplySettings" (
    "orgId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "greetingEn" TEXT,
    "greetingHi" TEXT,
    "parts" JSONB NOT NULL DEFAULT '{}',
    "starterQuestions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutoReplySettings_pkey" PRIMARY KEY ("orgId"),
    CONSTRAINT "AutoReplySettings_starterQuestions_check" CHECK (cardinality("starterQuestions") <= 4)
);

-- CreateTable
CREATE TABLE "AutoReplyPending" (
    "conversationId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutoReplyPending_pkey" PRIMARY KEY ("conversationId")
);

-- CreateIndex
CREATE INDEX "AutoReplyPending_orgId_idx" ON "AutoReplyPending"("orgId");

-- AddForeignKey
ALTER TABLE "AutoReplySettings" ADD CONSTRAINT "AutoReplySettings_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutoReplyPending" ADD CONSTRAINT "AutoReplyPending_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
