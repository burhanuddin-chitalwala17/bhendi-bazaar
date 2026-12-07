-- whatsapp-sending Q32: a send's products, for a template with a multi-product button. A new column with a default and a widened CHECK; nothing dropped.
ALTER TABLE "WhatsAppSend" ADD COLUMN "productIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- A send whose products all left the catalogue before it went fails NO_PRODUCTS, never reaching Meta.
ALTER TABLE "WhatsAppSend" DROP CONSTRAINT "WhatsAppSend_send_job_check";
ALTER TABLE "WhatsAppSend" ADD CONSTRAINT "WhatsAppSend_send_job_check" CHECK (
    "attempts" >= 0
    AND ("failReason" IS NULL OR "failReason" IN ('NOT_ON_WHATSAPP', 'NOT_DELIVERED', 'LIMIT', 'NO_NUMBER', 'NOT_CONNECTED', 'REFUSED', 'NO_PRODUCTS'))
);
