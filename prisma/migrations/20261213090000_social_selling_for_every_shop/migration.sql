-- feature-access Q36 on develop: the 2026-12-11 backfill predates the Social selling lock (Q38), so it is backfilled here.
INSERT INTO "OrgFeature" ("orgId", "feature", "enabled", "changedAt")
SELECT o."id", 'social_selling', true, now()
FROM "Org" o
ON CONFLICT ("orgId", "feature") DO UPDATE SET "enabled" = true, "changedAt" = now(), "changedById" = NULL
WHERE "OrgFeature"."enabled" = false;
