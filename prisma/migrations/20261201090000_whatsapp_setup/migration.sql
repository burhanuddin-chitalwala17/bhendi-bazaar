-- social-selling connect-whatsapp unit 2 (D3, D5): the setup job's step cursor, the one contact sync's
-- start, a new number's PIN (sealed), and the number's health as Meta last reported it. A failed setup
-- holds no token and no number (Q25, Q27): it leaves the one-shop indexes and the tokens check as a
-- disconnected row does. No data is dropped.
ALTER TABLE "ChannelConnection" ADD COLUMN "setupCursor" TEXT;
ALTER TABLE "ChannelConnection" ADD COLUMN "contactSyncStartedAt" TIMESTAMP(3);
ALTER TABLE "ChannelConnection" ADD COLUMN "registeredPinSealed" TEXT;
ALTER TABLE "ChannelConnection" ADD COLUMN "healthJson" JSONB;

ALTER TABLE "ChannelConnection" DROP CONSTRAINT "ChannelConnection_tokens_check";
ALTER TABLE "ChannelConnection" ADD CONSTRAINT "ChannelConnection_tokens_check" CHECK (
    ("state" IN ('DISCONNECTED', 'SETUP_FAILED') AND "accessToken" IS NULL AND "refreshToken" IS NULL)
    OR ("state" NOT IN ('DISCONNECTED', 'SETUP_FAILED') AND "channel" IN ('instagram', 'whatsapp') AND "accessToken" IS NOT NULL)
    OR ("state" NOT IN ('DISCONNECTED', 'SETUP_FAILED') AND "channel" NOT IN ('instagram', 'whatsapp') AND "refreshToken" IS NOT NULL)
);

DROP INDEX "ChannelConnection_one_shop_per_phone";
DROP INDEX "ChannelConnection_one_shop_per_business";
CREATE UNIQUE INDEX "ChannelConnection_one_shop_per_phone" ON "ChannelConnection"("channel", "externalPhoneId")
    WHERE "state" NOT IN ('DISCONNECTED', 'SETUP_FAILED') AND "externalPhoneId" IS NOT NULL;
CREATE UNIQUE INDEX "ChannelConnection_one_shop_per_business" ON "ChannelConnection"("channel", "externalBusinessId")
    WHERE "state" NOT IN ('DISCONNECTED', 'SETUP_FAILED') AND "externalBusinessId" IS NOT NULL;
