-- inbox-whatsapp unit 2: a template sent from a thread keeps campaigns' send id, so its statuses find it. Additive.
ALTER TABLE "Message" ADD COLUMN "templateSendId" TEXT;
CREATE INDEX "Message_orgId_templateSendId_idx" ON "Message"("orgId", "templateSendId");
