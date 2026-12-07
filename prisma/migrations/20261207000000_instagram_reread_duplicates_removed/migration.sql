-- Instagram's re-read named each DM `new_ig_dm_item:…` where its webhook said `ig_dm_item:…`, so every DM it read
-- was stored twice. The re-read now answers the webhook's id; this keeps one row per message, under the webhook's id.
-- Ids are base64 with `Z` as `ZA` and `=` as `ZD`; `ZD` is undone first, since an escaped `Z` is never followed by `D`.
-- MATERIALIZED: decode() must only ever see ids the guards let through.

-- The re-read's copy of a message the webhook also brought.
WITH ig AS MATERIALIZED (
  SELECT "id", "orgId", "conversationId", "author", "platformMessageId" AS p,
         decode(replace(replace("platformMessageId", 'ZD', '='), 'ZA', 'Z'), 'base64') AS raw
  FROM "Message"
  WHERE "platformMessageId" ~ '^(bmV3X2lnX2RtX2l0|aWdfZAG1faXRlbTox)[A-Za-z0-9]*$'
    AND replace(replace("platformMessageId", 'ZD', '='), 'ZA', 'Z') ~ '^[A-Za-z0-9]*={0,2}$'
    AND length(replace(replace("platformMessageId", 'ZD', '='), 'ZA', 'Z')) % 4 = 0
)
DELETE FROM "Message" WHERE "id" IN (
  SELECT reread."id" FROM ig AS reread JOIN ig AS hook
    ON hook."orgId" = reread."orgId" AND hook."conversationId" = reread."conversationId"
   AND hook.p LIKE 'aWdf%' AND hook.raw = substring(reread.raw FROM 5)
  WHERE reread.p LIKE 'bmV3%' AND reread."author" IN ('PERSON', 'APP')
);

-- Our own send whose echo the re-read attached first: the webhook's echo then landed as a second, APP row. Ours stays.
WITH ig AS MATERIALIZED (
  SELECT "id", "orgId", "conversationId", "author", "platformMessageId" AS p,
         decode(replace(replace("platformMessageId", 'ZD', '='), 'ZA', 'Z'), 'base64') AS raw
  FROM "Message"
  WHERE "platformMessageId" ~ '^(bmV3X2lnX2RtX2l0|aWdfZAG1faXRlbTox)[A-Za-z0-9]*$'
    AND replace(replace("platformMessageId", 'ZD', '='), 'ZA', 'Z') ~ '^[A-Za-z0-9]*={0,2}$'
    AND length(replace(replace("platformMessageId", 'ZD', '='), 'ZA', 'Z')) % 4 = 0
)
DELETE FROM "Message" WHERE "id" IN (
  SELECT hook."id" FROM ig AS ours JOIN ig AS hook
    ON hook."orgId" = ours."orgId" AND hook."conversationId" = ours."conversationId"
   AND hook.p LIKE 'aWdf%' AND hook.raw = substring(ours.raw FROM 5)
  WHERE ours.p LIKE 'bmV3%' AND ours."author" NOT IN ('PERSON', 'APP') AND hook."author" = 'APP'
);

-- What is left under a re-read id takes the webhook's, so a later status, reaction or re-read finds it.
WITH ig AS MATERIALIZED (
  SELECT "id", "orgId", "platformMessageId" AS p,
         decode(replace(replace("platformMessageId", 'ZD', '='), 'ZA', 'Z'), 'base64') AS raw
  FROM "Message"
  WHERE "platformMessageId" ~ '^bmV3X2lnX2RtX2l0[A-Za-z0-9]*$'
    AND replace(replace("platformMessageId", 'ZD', '='), 'ZA', 'Z') ~ '^[A-Za-z0-9]*={0,2}$'
    AND length(replace(replace("platformMessageId", 'ZD', '='), 'ZA', 'Z')) % 4 = 0
),
renamed AS MATERIALIZED (
  SELECT "id", "orgId", p,
         replace(replace(translate(encode(substring(raw FROM 5), 'base64'), E'\n', ''), 'Z', 'ZA'), '=', 'ZD') AS hook
  FROM ig
  WHERE convert_from(substring(raw FROM 1 FOR 15), 'LATIN1') = 'new_ig_dm_item:'
)
UPDATE "Message" AS m
SET "platformMessageId" = r.hook,
    "dedupeKey" = replace(m."dedupeKey", r.p, r.hook),
    "changeSeq" = nextval('"Message_changeSeq_seq"'),
    "updatedAt" = timezone('UTC', now())
FROM renamed AS r
WHERE m."id" = r."id"
  AND r.hook ~ '^[A-Za-z0-9]+$'
  AND NOT EXISTS (
    SELECT 1 FROM "Message" AS other
    WHERE other."orgId" = r."orgId" AND other."id" <> r."id"
      AND (other."platformMessageId" = r.hook OR other."dedupeKey" = replace(m."dedupeKey", r.p, r.hook))
  );
