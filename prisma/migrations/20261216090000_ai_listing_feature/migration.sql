-- ai-listing-assist D11 (programme Q5, Q41; R13): every existing shop gets the AI listing feature on.
-- Data only; drops nothing. A shop the admin already switched off keeps its row (ON CONFLICT DO NOTHING).
-- New shops get it through `grantAllToNewShop`, which grants every `FEATURE` entry.
INSERT INTO "OrgFeature" ("orgId", "feature", "enabled", "changedAt")
SELECT o."id", 'ai_listing', true, now()
FROM "Org" o
ON CONFLICT ("orgId", "feature") DO NOTHING;
