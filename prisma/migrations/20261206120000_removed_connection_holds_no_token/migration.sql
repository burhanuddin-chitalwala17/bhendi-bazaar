-- A social connection the platform told us was removed (Instagram's deauthorize, WhatsApp's removed or
-- offboarded) keeps its Needs reconnecting card but no token: the access is deleted at once (privacy policy §4).
ALTER TABLE "ChannelConnection" DROP CONSTRAINT "ChannelConnection_tokens_check";
ALTER TABLE "ChannelConnection" ADD CONSTRAINT "ChannelConnection_tokens_check" CHECK (
    ("state" IN ('DISCONNECTED', 'SETUP_FAILED') AND "accessToken" IS NULL AND "refreshToken" IS NULL)
    OR ("state" = 'NEEDS_RECONNECT' AND "channel" IN ('instagram', 'whatsapp') AND "lastErrorCode" IN ('removed_in_app', 'offboarded')
        AND "accessToken" IS NULL AND "refreshToken" IS NULL)
    OR ("state" NOT IN ('DISCONNECTED', 'SETUP_FAILED') AND "channel" IN ('instagram', 'whatsapp') AND "accessToken" IS NOT NULL)
    OR ("state" NOT IN ('DISCONNECTED', 'SETUP_FAILED') AND "channel" NOT IN ('instagram', 'whatsapp') AND "refreshToken" IS NOT NULL)
);

-- Connections removed before this change still held their access: it goes now, as it would have then.
UPDATE "ChannelConnection"
SET "accessToken" = NULL, "accessTokenExpiresAt" = NULL, "refreshToken" = NULL, "refreshTokenExpiresAt" = NULL, "registeredPinSealed" = NULL
WHERE "state" = 'NEEDS_RECONNECT' AND "channel" IN ('instagram', 'whatsapp') AND "lastErrorCode" IN ('removed_in_app', 'offboarded');
