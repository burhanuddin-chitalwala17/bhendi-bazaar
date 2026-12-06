-- Instagram's re-read named each message `new_ig_dm_item:…` where its webhook said `ig_dm_item:…`, so every DM it read
-- was stored a second time. The re-read now answers the webhook's id; its copies go, the webhook's row stays.
-- Ids are base64 with `Z` as `ZA` and `=` as `ZD`; `ZD` is undone first, since an escaped `Z` is never followed by `D`.
WITH ig AS (
  SELECT "id", "orgId", "conversationId", "platformMessageId" AS p,
         decode(replace(replace("platformMessageId", 'ZD', '='), 'ZA', 'Z'), 'base64') AS raw
  FROM "Message"
  WHERE "platformMessageId" ~ '^(bmV3X2lnX2RtX2l0|aWdfZAG1faXRlbTox)[A-Za-z0-9]*$'
    AND replace(replace("platformMessageId", 'ZD', '='), 'ZA', 'Z') ~ '^[A-Za-z0-9]*={0,2}$'
    AND length(replace(replace("platformMessageId", 'ZD', '='), 'ZA', 'Z')) % 4 = 0
)
DELETE FROM "Message" WHERE "id" IN (
  SELECT reread."id" FROM ig AS reread
  WHERE convert_from(substring(reread.raw FROM 1 FOR 15), 'LATIN1') = 'new_ig_dm_item:'
    AND EXISTS (
      SELECT 1 FROM ig AS hook
      WHERE hook."orgId" = reread."orgId" AND hook."conversationId" = reread."conversationId"
        AND hook.p LIKE 'aWdf%' AND hook.raw = substring(reread.raw FROM 5)
    )
);
