-- whatsapp-sending unit 2: the send job's record on each row (D2). Adds columns only; nothing is dropped.
ALTER TABLE "WhatsAppSend" ADD COLUMN "platformMessageId" TEXT;
ALTER TABLE "WhatsAppSend" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "WhatsAppSend" ADD COLUMN "failReason" TEXT;
ALTER TABLE "WhatsAppSend" ADD COLUMN "sentAt" TIMESTAMP(3);
ALTER TABLE "WhatsAppSend" ADD COLUMN "settledAt" TIMESTAMP(3);

ALTER TABLE "WhatsAppSend" ADD CONSTRAINT "WhatsAppSend_send_job_check" CHECK (
    "attempts" >= 0
    AND ("failReason" IS NULL OR "failReason" IN ('NOT_ON_WHATSAPP', 'NOT_DELIVERED', 'LIMIT', 'NO_NUMBER', 'NOT_CONNECTED', 'REFUSED'))
);
