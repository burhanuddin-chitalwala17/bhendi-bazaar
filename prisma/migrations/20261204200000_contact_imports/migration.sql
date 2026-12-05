-- audience unit 4: files of contacts and who each named (D3, Q15, Q30). New tables only; nothing is dropped.
-- CreateTable
CREATE TABLE "ContactImport" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'QUEUED',
    "rows" JSONB NOT NULL,
    "total" INTEGER NOT NULL,
    "valid" INTEGER NOT NULL,
    "skipped" INTEGER NOT NULL,
    "added" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "ContactImport_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ContactImport_state_check" CHECK ("state" IN ('QUEUED', 'DONE'))
);

-- CreateTable
CREATE TABLE "ContactImportMember" (
    "importId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,

    CONSTRAINT "ContactImportMember_pkey" PRIMARY KEY ("importId","contactId")
);

-- CreateIndex
CREATE INDEX "ContactImport_orgId_createdAt_idx" ON "ContactImport"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "ContactImportMember_contactId_idx" ON "ContactImportMember"("contactId");

-- AddForeignKey
ALTER TABLE "ContactImport" ADD CONSTRAINT "ContactImport_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactImportMember" ADD CONSTRAINT "ContactImportMember_importId_fkey" FOREIGN KEY ("importId") REFERENCES "ContactImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactImportMember" ADD CONSTRAINT "ContactImportMember_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
