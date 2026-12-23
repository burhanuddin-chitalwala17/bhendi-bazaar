-- sale-preview D3: a listing started at Put on sale is made 'choose' (it has not yet looked for pages like the product).
-- Widens the check only, so an older build, which never writes 'choose', runs against it unchanged (ADR-0087). Drops no data.
ALTER TABLE "PlatformListing" DROP CONSTRAINT "PlatformListing_create_mode_check";
ALTER TABLE "PlatformListing" ADD CONSTRAINT "PlatformListing_create_mode_check" CHECK ("createMode" IS NULL OR "createMode" IN ('offer', 'new', 'choose'));
