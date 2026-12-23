# Handoff — listing-drafts U7 (done; release N+1 starts here)

- **Written:** 2026-12-15, by the U7 build session
- **Branch:** `ai-listing-build` (chain A)
- **TRD:** [D9](../docs/specs/ai-listing/listing-drafts/trd.md), Delivery item 7. Decision Q31 logs the choices U7 made
  (`implemented (unit 7)`). U8 was **not** started: the owner asked this session not to start the next unit.

## What U7 did
- `server/shared/quiet-writes.ts` (new):
  - `quietDraftWrites(productId, fn)` is the scope a draft save runs in. A refusal retries `fn` once outside every
    scope (`scope.exit`) and logs `[quiet-writes] retried loud`.
  - `inQuietScope` is the same scope with no retry, which tests use.
  - `quietWritesPlugin` is the Prisma `comments` plugin. `QUIET_TABLES` and `refusedWrites` are the rule it applies.
  - The `AsyncLocalStorage` lives on `globalThis`, like table-writes' registry.
- `server/shared/prisma.ts` registers the plugin: `comments: [quietWritesPlugin]`.
- `server/shared/table-writes.ts`:
  - `statementWrites(sql)` returns each write's verb and table. `tablesWritten` is built on it.
  - `QUIET_TAG` holds the tag. `noteStatement` skips a statement whose trailing comment carries `quiet='draft'`.
  - Function calls are now also matched when quoted.
- `tests/unit/answers-live-in-values.test.ts`: the writer scan matches a call (`bb_…(`), not a bare name.
  `quiet-writes.ts` names `bb_write_answers` without calling it.

## Seams for U8
- Wrap each draft command (`createDraft`, `patchDraft`, `removeDraft`) as
  `quietDraftWrites(id, () => prisma.$transaction(...))`. `fn` must be one transaction, because the retry re-runs all of it.
- **Do not catch errors inside the transaction.** A refusal the save swallows still rejects the scope and is retried
  loud, but the swallowed run has already committed. A `patchDraft` compare-and-set would then conflict with its own
  first commit.
- Only `bb_write_answers` is quiet. `bb_write_inherited`, `bb_rederive_answers` and every other `bb_` function are refused.
- An `INSERT` into `MediaAsset` is quiet. An `UPDATE`, a `DELETE` or an upsert of one is not.
- Put on sale runs outside the scope. It must still clear each table in `QUIET_TABLES` by name (D12). No helper for
  that exists yet: add one beside `noteStatement` in U8.

## Surprises
- Prisma model promises are lazy: they run only when `.then` is called. `scope.run(fn)` returned the promise unstarted,
  so the statement ran outside the scope. `inQuietScope` awaits `fn` inside the scope, and `db-ops-budget`'s refusal
  test passes a bare `prisma.org.update(...)` to keep it that way.
- The plugin is called once per statement. A throw rejects the statement before it runs, and the transaction rolls
  back. `BEGIN`/`COMMIT` never reach the plugin. Prisma appends tags as `<sql> /*k='v',…*/`, keys sorted.
- As before: Postgres was down after the container restarted (`service postgresql start`), and the Prisma client
  was stale (`npx prisma generate`).

## Verify
- `npm run gate`: PASS.
- `npm run test:integration` with `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci`:
  105 files and 793 tests pass.
- 16 mutations, all red. The commit body lists them.
