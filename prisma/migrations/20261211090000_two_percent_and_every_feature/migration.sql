-- Owner, 2026-12-11: the platform takes 2% on every sale, and every shop holds every paid feature.
-- Past ledger lines keep the rate they were snapshotted at (payouts D4); only future sales change.
ALTER TABLE "Org" ALTER COLUMN "commissionBps" SET DEFAULT 200;
UPDATE "Org" SET "commissionBps" = 200 WHERE "commissionBps" <> 200;
UPDATE "OrgCommissionRule" SET "rateBps" = 200 WHERE "rateBps" <> 200;

-- feature-access Q36: every existing shop gets every feature on. Keys are `FEATURE` values.
INSERT INTO "OrgFeature" ("orgId", "feature", "enabled", "changedAt")
SELECT o."id", f."feature", true, now()
FROM "Org" o CROSS JOIN (VALUES ('channels'), ('storefront'), ('image_enhancement')) AS f("feature")
ON CONFLICT ("orgId", "feature") DO UPDATE SET "enabled" = true, "changedAt" = now(), "changedById" = NULL
WHERE "OrgFeature"."enabled" = false;
