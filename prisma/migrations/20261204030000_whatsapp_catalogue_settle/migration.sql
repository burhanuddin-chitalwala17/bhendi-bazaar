-- social-selling whatsapp-catalogue-import unit 1 (D1, TRD "Data model"): where settling a WhatsApp
-- number's existing catalogue has got to, `SETTLE_STATE`. Null on every other connection. No data is dropped.
ALTER TABLE "ChannelConnection" ADD COLUMN "settleState" TEXT;
