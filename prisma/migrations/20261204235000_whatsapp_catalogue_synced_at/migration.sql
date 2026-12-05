-- whatsapp-catalogue unit 4 (Q20): when a sync last finished, even one that had nothing to send, so the
-- card's "updated" and Sync now's "Updated just now." move. Additive; nothing is dropped.
ALTER TABLE "WhatsAppCatalogue" ADD COLUMN "syncedAt" TIMESTAMP(3);
