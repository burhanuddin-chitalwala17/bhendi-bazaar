# Social selling — build handoff

- **Verified:** 2026-11-30
- **Branch:** `meta-whatsapp-connector`. Never merge it into `main`; never touch `inappnotification`; never force-push.
- **Read first:** [trd.md](trd.md) (architecture), [decisions.md](decisions.md), ADR-0088…0091, then the unit's own
  subfeature spec, decisions, ux and trd.

> Read this file to continue the build from any account. It is updated after every unit, so the branch's last
> commit and this file agree on where the build stands.

## Start here (new account or session, 2026-11-30)

**State.** 29 of 81 units are built and on this branch. Nothing is running. Every lane worktree and its database
from the last run is obsolete; delete them (see *Clean up*). **The build is paused**: the owner is changing how it
runs to cut cost and time before it restarts. Do not start units until the owner says the new approach is in.

**Before the first unit, check:**
1. `git log -1` on `origin/meta-whatsapp-connector` is this file's commit or later.
2. On a fresh `bhendi_bazaar_ci`: `npx prisma migrate deploy`, `npm run gate` (green at the merge), then
   `npm run test:integration` (at the merge: 973 passed, 11 failed, 21 skipped — see *Known test failures*).

**Prompt for one unit** (fill in `<feature>`, `<n>` and the Delivery line from the subfeature's `trd.md`):

```
Build <feature> unit <n> by invoking the bb-build skill (as `/bb-build <feature> unit <n>`). Work only on branch
meta-whatsapp-connector in your own worktree: fetch and pull --ff-only first. Build exactly this one unit (Delivery
<n>: <description>). Environment: Node 22 (`export PATH=$HOME/.nvm/versions/node/v22.23.3/bin:$PATH`),
`export GIT_TRACE2_EVENT=0` (git hangs on the git-ai daemon otherwise), a disposable local database named exactly
`bhendi_bazaar_ci` (tests/helpers/test-db.ts silently skips any other name). Failing test per acceptance id first;
mutation-test each new guard; `npm run gate` (stop after two identical failures and report); run this unit's own
integration tests, and the full suite once before the final commit. /bb-review in a fresh subagent; fix its findings.
Commit subject `<subfeature> unit <n>: <what changed>` — the hook caps the part before the colon at 40 characters,
so drop a parent path (`notifications-core unit 2:`, not `notification-hub/notifications-core unit 2:`); add
[CONTRACT]/[MIGRATION] where they apply; trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
Write commit messages with `git commit -F -`, never a shared temp file. A new migration must sort after every one on
the branch. Before pushing: `git pull --rebase origin meta-whatsapp-connector`, re-run the gate if code arrived,
then push. Never force-push, never push to main, never touch inappnotification. Record any departure from ux.md or
the TRD as a Q row in the subfeature's decisions.md, numbered after the highest Q already there. Then update
docs/specs/social-selling/build-handoff.md (move the unit to Done with its commit), commit and push it. Finish with a
report under 150 words. Do not start the next unit.
```

**Lessons from the last run (apply them):**
- **Cost.** A unit costs ~150–340k tokens. The long-running master session cost the most, because every unit
  report landed in its context. Keep any master small: start it per batch, have it read only this file and unit
  reports, or replace it with a script that reads the `after …` marks.
- **Parallel lanes.** 13 lanes on a 12-core Mac made each unit take 1–2.5 h instead of ~26 min, and caused false
  test failures. Use about 6. Each lane needs its own worktree, `node_modules`, and Postgres instance holding a
  `bhendi_bazaar_ci`, and should cap vitest with `VITEST_MAX_WORKERS=2`.
- **Collisions between lanes.** Parallel units collided on migration timestamps, `decisions.md` Q numbers,
  `ARCHITECTURE.md` counts (regenerate with `node scripts/docs-counts.mjs`) and shared registries
  (`feature-registry.ts`, `worker/main.ts`, `module-boundaries.test.ts`). Assign timestamps and Q numbers up front,
  or rebase one lane at a time.
- **Cross-unit invariants.** A unit that adds a rule every writer must follow (inbox-core U2's `lockFeed`) must
  also fix the writers already on the branch. Units built in parallel will not have it.
- **Spend limit.** When the account's limit hits, every lane stops at once. Work is kept if sessions commit at
  green checkpoints. Resume a stopped session with a message rather than starting a new one.

## Ready to start now (dependencies met)

connect-whatsapp U2 · consent-core U2 · inbox-core U5 · inbox-instagram U2 · instagram-publishing U2 ·
ai-images/social-posts U2 · whatsapp-status-kit U1 · order-updates U1. Each unit's `after …` mark in its TRD's
Delivery list is the source of truth; recompute after every unit lands.

## Pending (52 units)

| Unit | Delivery | After |
|---|---|---|
| social-posts U2 | Lettering and its check | after U1 and U3 |
| social-posts U4 | Make a picture from the composer with presets and Add words, Write a c | after U1, U2, U3 and post-composer U4 |
| bulk-publish U1 | Read model and fix groups | after whatsapp-catalogue U2 |
| bulk-publish U2 | Suggestions, review, run (behaviour) | after U1 |
| bulk-publish U3 | UI | after U2 |
| demand-alerts U1 | Triggers and audience rules (behaviour) | after notifications-core U1 and product-answers U2 |
| demand-alerts U2 | Re-check, guards, hours; switches and activity UI | after U1, hub-marketing U1, whatsapp-sending U1 and notifications-core U3 |
| hub-marketing U1 | WhatsApp plug and fallback order (behaviour) | after notifications-core U1, whatsapp-sending U2 and consent-core U1 |
| hub-marketing U2 | Unsubscribe headers, page, undo | after U1 and consent-core U1 |
| order-updates U1 | Events from checkout and fulfilment through the hub (behaviour unchang | after notifications-core U2 |
| order-updates U2 | WhatsApp plug for utility, fallback, card | after U1, hub-marketing U1, whatsapp-sending U3 and notifications-core U3 |
| audience U1 | Contacts page, figures, masked numbers (UI over consent-core) | after consent-core U1 and connect-whatsapp U2 |
| audience U2 | Checkout box and store button (behaviour) | after consent-core U2 |
| audience U3 | Lists (filter and picked) | after U1 |
| audience U4 | Files and first offer | after U1, consent-core U3 and whatsapp-sending U3 |
| comment-automations U1 | Model, matcher, sink, claim and send (behaviour) | after inbox-instagram U2, inbox-core U3, checkout-links U1 and post-composer U1 |
| comment-automations U2 | Default-on hook, activity, pause | after U1 and post-composer U2 |
| comment-automations U3 | Composer panel and shop-wide rule UI | after U2, post-composer U4 and enquiry-autoreplies U3 |
| connect-whatsapp U2 | Setup job and health (behaviour: Connected) | after U1 |
| connect-whatsapp U3 | Card states, checklist, disconnect (UI) | after U2 and connect-instagram U3 |
| consent-core U2 | Keyword sink with replies; contact sync sink | after U1 and inbox-core U3 |
| enquiry-autoreplies U1 | Settings, `decide`, sink (behaviour) | after inbox-core U1 and comment-automations U1 |
| enquiry-autoreplies U2 | Delayed greeting with typing; answers; handover | after U1, inbox-core U3 and U4 and whatsapp-sending U1 |
| enquiry-autoreplies U3 | Settings tab and Try it (UI); ice breakers | after U2, inbox-core U5 and inbox-instagram U2 |
| inbox-core U5 | UI and the tab bar slot | after U2, U3 and U4 |
| inbox-instagram U2 | Source: DM, replies, hide | after U1 and inbox-core U3 |
| inbox-instagram U3 | Reconcile, access-off note | after U2 and connect-instagram U2 |
| inbox-whatsapp U2 | Source sends, templates outside window, statuses | after U1, inbox-core U3 and whatsapp-sending U3 |
| inbox-whatsapp U3 | Order card and checkout link; media | after U2 and checkout-links U2 |
| instagram-publishing U2 | Publish with quota, polling, reuse (behaviour) | after U1 and post-composer U2 |
| instagram-publishing U3 | Fields, place search, AI note | after U2 and post-composer U4 |
| post-composer U3 | Waiting, release, late hold; adds the `connection ready` event, emitte | after U2, ai-images/social-posts U3, notifications-core U1, connect-instagram U2 and connect-whatsapp U2 |
| post-composer U4 | Posts page and composer (UI) | after U3 |
| product-answers U1 | Reference, intent, answer (behaviour) | after enquiry-autoreplies U2, comment-automations U1, post-composer U1 and checkout-links U2 |
| product-answers U2 | Which-one, back-in-stock request, counts | after U1 and consent-core U1 |
| product-answers U3 | Strip and switch (UI) | after U2, inbox-core U5 and enquiry-autoreplies U3 |
| social-home U1 | Figures and card (UI) | after inbox-core U2, post-composer U3, product-answers U2, whatsapp-sending U2, connect-instagram U3 and connect-whatsapp U3 |
| social-home U2 | Admin overview | after inbox-core U3, whatsapp-sending U2 and connect-whatsapp U2 |
| whatsapp-campaigns U1 | Model, review, confirm (behaviour) | after audience U3 and whatsapp-sending U3 |
| whatsapp-campaigns U2 | Run, stop, resume, late | after U1, whatsapp-sending U2 and whatsapp-catalogue U2 |
| whatsapp-campaigns U3 | Report; UI | after U2 and audience U1 |
| whatsapp-catalogue-import U1 | Reader and the Listings page with WhatsApp as source (behaviour) | after connect-whatsapp U2 |
| whatsapp-catalogue-import U2 | Done push through the catalogue item builder | after U1 and whatsapp-catalogue U2 |
| whatsapp-catalogue-import U3 | Unreadable path and card step | after U2 |
| whatsapp-catalogue U2 | Create/attach, sync and batches (behaviour) | after U1 and connect-whatsapp U2 |
| whatsapp-catalogue U3 | Triggers from catalog and promotions; nightly pass | after U2 |
| whatsapp-catalogue U4 | Card line, details, Sync now (UI) | after U3 |
| whatsapp-sending U2 | Send job, statuses, settlement | after U1 and connect-whatsapp U2 |
| whatsapp-sending U3 | Templates and starters | after U1 and connect-whatsapp U2 |
| whatsapp-sending U4 | Messaging page, limit sheet, templates UI | after U2 and U3 |
| whatsapp-status-kit U1 | Plug, rendition, events (behaviour) | after post-composer U2 and notifications-core U1 |
| whatsapp-status-kit U2 | Handoff page and QR (UI) | after U1 |

## Done (29 of 81 units)

| Unit | Commit (subject on the branch) |
|---|---|
| meta-foundation U1–U5 | `meta-foundation unit 1` … `unit 5` — Graph client, signed intake, drain and lanes, deauthorize and data deletion, seal, retention and sweep. Implemented |
| connect-instagram U1 | `connect-instagram unit 1: connect and callback` and its review fixes |
| connect-instagram U2 | `connect-instagram unit 2: renewal, health, disconnect [CONTRACT]` (d2fcd2b9) |
| connect-instagram U3 | `connect-instagram unit 3: card, checklist, Turn on replies, return notes [CONTRACT] [MIGRATION]` (8f01f51a); rebuilt by the second account. Gate green, integration 823 passed. Departs from ux.md per decisions Q19, accepted as built by the owner 2026-11-25 |
| whatsapp-catalogue U1 | `whatsapp-catalogue unit 1: item builder and content hash` (5719a40f). Q15 (brand, condition sent; reversible) |
| consent-core U1 | `consent-core unit 1: audience domain, contacts, consent log, projection and may [CONTRACT] [MIGRATION]` (5c0426f6) |
| post-composer U1 | `post-composer unit 1: post model, drafts and version-checked autosave [CONTRACT] [MIGRATION]` (6d949b2b). Q15: stale autosave's 409 omits the newer draft (reversible) |
| inbox-core U1 | `inbox-core unit 1: conversations and messages land from the sinks, sealed per shop [MIGRATION]` (d8198a91). Q17 per-table sequences, Q18 extra columns; unsent Instagram messages parked for the owner |
| checkout-links U1 | `checkout-links unit 1: links made, opened once per cart at today's prices [CONTRACT] [MIGRATION]` (1f176af0). Q4–Q6 |
| whatsapp-sending U1 | `whatsapp-sending unit 1: campaigns domain, settings, rates, spend, and the port [CONTRACT] [MIGRATION]` (7297beae). Q14–Q21; **owner: confirm the per-message rates (87 and 12 paise) against Meta's price list before the first paid send** |
| notifications-core U1 | `notifications-core unit 1: events, deliveries, email plug, badge [CONTRACT] [MIGRATION]` (747bb0c8). Q9, Q10; TRD D7 (13-month retention) had no unit — assigned to U3 by the master |
| inbox-whatsapp U1 | `inbox-whatsapp unit 1: WhatsApp messages land — E.164 keys, re-key on new user id, locations, echo time` (726a4a53). Q12; Meta's `user_changed_user_id` field name assumed |
| ai-images/social-posts U1 | `ai-images/social-posts unit 1: social purpose, social.v1 prompt, model order and post presets [CONTRACT] [MIGRATION]` (da60a4ab). Q50 in ai-images/decisions.md; presets route moves to U4 |
| connect-whatsapp U1 | `connect-whatsapp unit 1: CSP, SDK leaf, single-use state, signup route [CONTRACT] [MIGRATION]` (22a5bfed, fbdaa85f). Q18–Q25; **TRD D4 (Meta's weekly limit) has no unit — needs the sandbox's error code**; Q25 left to U2 |
| ai-images/social-posts U3 | `ai-images/social-posts unit 3: captions from live facts, price staleness and Update price [CONTRACT] [MIGRATION]` (40ec4f42). Q50–Q53: `captionStillTrue(postId, caption)` takes the caption |
| checkout-links U2 | `checkout-links unit 2: checkout groups a link's items with its notes, the size step, order attribution [CONTRACT]` (217ab934, 905ed63f). Q7–Q10; Q9: a forwarded link may point at an unpaid order |
| instagram-publishing U1 | `instagram-publishing U1: container builders and Instagram renditions` (ae9a34f4). Q11: carousels pictures only; U2 to confirm story tag positions |
| notifications-core U3 | `notifications-core unit 3: morning email, prefs, Needs you bell, retention [CONTRACT] [MIGRATION]` (deb91934). Q11 retention (D7) built here; Q12–Q14, Q7 daily retention |
| inbox-core U4 | `inbox-core unit 4: needs you, waiting event, support shares and log, retention [CONTRACT] [MIGRATION]` (b2b357b7). Q19–Q21; support's shared-chat service has no admin screen yet (parent Q34, Later) |
| inbox-core U3 | `inbox-core unit 3: replies held 7 s with Undo, one retry, uncertain never resent [CONTRACT] [MIGRATION]` (55400612). Q22 |
| notifications-core U2 | `notifications-core unit 2: parcel notices moved onto the hub, words unchanged [CONTRACT] [MIGRATION]` (faa74340). **Q15 for the owner: the 13-month cleanup now also deletes existing parcel-notice history** |
| consent-core U3 | `consent-core unit 3: first-offer claim, forgetPerson and stop markers, retention [CONTRACT] [MIGRATION]` (4f08e533). Q13–Q16; new secret `CONTACT_HASH_KEY`; nothing calls `forgetPerson` yet |
| inbox-instagram U1 | `inbox-instagram unit 1: Instagram DMs, story replies, mentions, comments and seen events land` (69e1904e). Q11 |
| post-composer U2 | `post-composer unit 2: plug registry, schedule, publish-due and Posts read model [CONTRACT] [MIGRATION]` (f3d71a33). Q16, Q18; **Q17: the post sweep moves to U3** |
| inbox-core U2 | `inbox-core unit 2: list, thread, read state, counts, search, changes feed [CONTRACT] [MIGRATION]` (ab8cd3cc). Its decisions are Q23–Q25 (renumbered at the merge from Q19–Q21, which U3/U4 had taken) |
| Merge | The four units above were built in parallel lanes and committed locally while GitHub was unreachable; merged onto the branch 2026-11-30, migrations renamed to sort last, and every inbox writer made to take `lockFeed` first (ae9fcb14) |
| Planning | notification-hub and publishing units marked (7017d471); all remaining units marked, social-posts U4 added, connection-ready event in post-composer U3 (34f25c60) |
| Process | ADRs renumbered 0084–0087; rebased on main; next units' dependencies marked in their TRDs |


## Known test failures on the branch (not caused by the merge)

- `meta-drain` fails 2 of 9 **on its own**, on the branch before the merge too ("a sink that is down…", "one drain
  per account…" / "a poison event…"). Investigate before relying on it.
- In a full run, `bulk-sheet-marker`, `channel-connections`, `instagram-upkeep`, `marketplace-publish` and
  `org-channels` fail, but each passes alone: they depend on test order or share rows. Fix them, because every full
  run pays to explain them.

## Clean up from the last run (owner's Mac)

Worktrees `bhendi-bazaar-ss-lane4`, `-lane5`, `-lane6`, `-lane12` and `bhendi-bazaar-ss-master`, with their local
branches, are superseded by this branch. Their Postgres instances are in `Bhendi-bazaar-master/.pg-lanes/` (ports
5435–5437, 5443). Stop each with `pg_ctl -D <dir> stop`, then remove the worktrees and branches.

## Owner's open items (none blocks the build)

- **Before go-live:** new secret `CONTACT_HASH_KEY` (64 hex, never rotate) on site and worker (`WORKER_ENV_`,
  `WORKER_STAGING_ENV_`), from consent-core U3. Notifications-core Q15: the 13-month cleanup also deletes existing
  parcel-notice history. Whatsapp-sending's per-message rates (87 and 12 paise) unverified against Meta's price list.
- **Gaps with no unit:** connect-whatsapp TRD D4 (Meta's weekly limit; needs the sandbox's error code); a caller for
  consent-core's `forgetPerson` (Meta's deletion id matches no contact); an admin screen for support's shared-chat
  open (inbox-core, parent Q34, Later).
- **Defaults the master chose, owner may revisit:** comment-automations U2–U3 build the composer's `afterSchedule`
  hook and panel slot; connect cards show steps whose feature is unbuilt but open nothing (as connect-instagram Q19);
  bulk-publish waits for whatsapp-catalogue U2.

- Meta app: Business Verification; register `<domain>/api/channels/instagram/callback` (Instagram Login redirect),
  `/api/channels/instagram/deauthorize` (deauthorize) and `/api/channels/meta/data-deletion` (data deletion).
- Set `SOCIAL_CONNECT=instagram` (later `,whatsapp`) with the `META_*` settings (docs/OPERATIONS.md) when opening.
- To verify on dev with the owner's account: Instagram's token answer shape and Bearer-header acceptance; that the
  deauthorize `user_id` equals the `/me` `user_id`; Meta's "message access off" error code; contact re-sync on
  WhatsApp reconnect; Instagram unsend API.
- A stray `/migration.sql` at the container root (outside the repo) can be deleted.

## Blockers raised by build sessions

- 2026-11-25 owner decisions: post-composer U3 adds the "connection ready" event (emitted from the connect
  flows); ai-images/social-posts gets a UI unit 4; social-posts U3 builds before U2 (U2's check reads text back).
- 2026-11-25: connect-instagram Q19 (card departs from ux.md) — **owner accepted it as built**.
- 2026-11-25: the first account's U3 push problem is resolved by the rebuild above; its local commits are obsolete.

- 2026-11-25: the U3 session's push to origin was refused three times by its auto-mode safety check (see
  Continue here 1).
- **Seed fails on a fresh database** (not this feature, found by U3): a migration creates the platform org and
  `20261121110000_shop_credits` grants it a `CreditLine`, which `prisma/seed.ts` never deletes, so the org delete
  hits `CreditLine_orgId_fkey`. Workaround: delete the `CreditLine` rows, then seed.
- 2026-11-24 19:50 UTC: the U3 session hit the account's 5-hour usage limit before pushing anything; resumed
  2026-11-25 04:30 UTC after the reset. A stopped session is resumed with a message, not restarted.
- (Not this feature.) The U2 session holds two local commits for `main` (push settings, CLAUDE.md); the repo's
  deny rule refuses a push to `main`, so the owner pushes those or merges them by PR. Both are already on this
  branch as 111f5652 and 0c696196.
