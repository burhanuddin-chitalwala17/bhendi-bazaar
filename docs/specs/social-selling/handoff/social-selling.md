# Social selling — how each build session runs (ADR-0085)

- **Verified:** 2026-12-03
- **Branch:** `meta-whatsapp-connector`. Never push to `main`, never force-push, never touch `inappnotification`.

Each cloud session builds **one unit**, records it, and stops. Units are started by `scripts/lanes/run.mjs` on the
owner's Mac, in local lanes ([local-lane.md](local-lane.md) replaces the checkout, environment and push steps here). The unit list, with each unit's `after` marks, is the *Pending* table in
[../build-handoff.md](../build-handoff.md); the unit's own TRD Delivery list is the source of truth when they differ.

## Feature paths (for `/bb-build`)

| Short name | Feature path |
|---|---|
| social-posts | `ai-images/social-posts` |
| notifications-core, order-updates, hub-marketing, demand-alerts | `notification-hub/<name>` |
| bulk-publish, checkout-links | `<name>` |
| everything else | `social-selling/<name>` |

## 1. Build the unit

1. `git fetch origin meta-whatsapp-connector && git checkout meta-whatsapp-connector && git pull --ff-only`.
2. Read `handoff/<short>-u<n-1>.md` here if it exists, then the files it names. Invoke `/bb-build <feature path> unit <n>`
   and build exactly that unit: failing test per acceptance id first; mutation-test each new guard; `/bb-review` in
   a fresh subagent and fix its findings. Departures from ux.md or the TRD become a Q row in that subfeature's
   `decisions.md`, numbered after the highest Q there.
3. **Environment.** The setup script prepares `bhendi_bazaar_ci` (check `pg_isready`; if not, run
   `bash scripts/cloud-setup.sh`). Never use the environment's `DATABASE_URL`: it is a remote database. Run tests as
   `env -u MIGRATE_DATABASE_URL -u CREDENTIAL_KEYS DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci …`
   (the container's real `CREDENTIAL_KEYS` fails `instagram-upkeep`). `npm run gate`; this unit's integration
   tests; the full `npm run test:integration` once before the final commit. It runs one file at a time and is
   green on the branch (2026-12-03): any failure in it is real. Never add `--file-parallelism` or a worker count
   to it — its files share one database. If Postgres stops, `service postgresql start`.
4. Two identical failures stop the unit (CLAUDE.md). Then write `handoff/<short>-u<n>.md` with **Status: stopped**,
   the failure and your hypothesis, commit and push it, start nothing, and report.

## 2. Commit and push

- Subject `<short> unit <n>: <what changed>` (≤40 characters before the colon), `[CONTRACT]`/`[MIGRATION]` where
  they apply, ending with the attribution trailer your session's instructions give. `git commit -F -`.
- Write `handoff/<short>-u<n>.md` (about 40 lines: **Status: done**, commit, files changed, seams the next unit
  builds on, surprises, how to verify) and commit it with the unit. Do not edit `../build-handoff.md`: eight
  sessions run at once, and that file would conflict on every push.
- Before pushing: `git pull --rebase origin meta-whatsapp-connector`. Other sessions push in parallel, so expect:
  - a **migration** of yours that no longer sorts after every other one: rename its folder to a newer timestamp;
  - **registries** (`feature-registry.ts`, `worker/main.ts`, `module-boundaries.test.ts`, the rate-limit registry):
    keep both sides' entries;
  - **`ARCHITECTURE.md` counts**: regenerate with `node scripts/docs-counts.mjs`; indexes with `npm run docs:index`;
  - a **Q number** taken in the same `decisions.md`: renumber yours.
  Re-run `npm run gate` if code arrived, then `git push origin meta-whatsapp-connector`. Retry the pull-and-push on
  rejection; never force.

## 3. Stop

Claim and start nothing. A cloud build session has no tool to start another session (2026-12-03), and a claim
nobody builds stalls the units behind it. The local runner starts the next units
(`scripts/lanes/run.mjs`), reading every unit's `after` marks with `scripts/social-round.mjs`.

Stop with a report under 150 words: the commit, tests run and Q rows added.
