# Social selling — building a unit in a local lane

- **Verified:** 2026-12-03
- **Started by:** `node scripts/lanes/run.mjs` on the owner's Mac (owner, 2026-12-03: the build runs locally)

A lane session is a headless Claude Code session the runner starts in `lanes/lane<n>/`, a worktree beside the main
checkout. Follow [social-selling.md](social-selling.md) for the unit, with this file replacing its checkout,
environment and push steps. Nothing else changes: failing test first, mutation-test each new guard, `/bb-review`
in a fresh subagent, the two-identical-failures stop.

## Checkout

The runner has already put this worktree on branch `lane-<n>` at the tip of `meta-whatsapp-connector`, with
packages installed and every migration applied. Do not check out, pull or switch branches before you start.

## Environment

- `DATABASE_URL` is already set to this lane's own Postgres (`localhost:544<n>`, database `bhendi_bazaar_ci`).
  Use it as it is. **Never** use `postgres:postgres@localhost:5432`, `service postgresql start` or
  `scripts/cloud-setup.sh`: those are for cloud sessions.
- Node 22 is first on `PATH`, `MIGRATE_DATABASE_URL` and `CREDENTIAL_KEYS` are unset, and `VITEST_MAX_WORKERS=2`
  is set for unit tests (`test:integration` ignores it and runs one file at a time).
- If this lane's Postgres stops: `bash ../../bhendi-bazaar/scripts/lanes/setup-lane.sh $LANE`.
- Run every check in the foreground: `npm run gate` takes about 3 minutes and the full `npm run test:integration`
  about 2. **This session ends when your turn ends**, so never end it waiting for a background command.

## Push

Commit the unit and its `handoff/<short>-u<n>.md` report on `lane-<n>`, then:

```
git pull --rebase origin meta-whatsapp-connector
git push origin HEAD:meta-whatsapp-connector
```

Never push `lane-<n>` itself and never push to `main`. A conflict on the rebase is handled as social-selling.md
§2 says (migration timestamps, registries, `ARCHITECTURE.md` counts, Q numbers); re-run `npm run gate` if code
arrived. The runner checks that your report is on `origin` before it gives the lane to the next unit.

## Stop

Claim and start nothing: the runner does that. Stop with a report under 150 words.
