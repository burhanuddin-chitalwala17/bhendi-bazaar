# post-composer unit 3 — waiting, release, late hold, connection ready

- **Status:** done
- **Commit:** `post-composer unit 3: waiting, release, price and late holds …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q13, Q14, Q17 implemented; Q19–Q21 added (offer stored as `offeredAt`, one release route with
  "Publish as is" by version, the `LATE` state and the sweep). ux.md gains the "Held: late" row (Q21).

## What changed
- `server/shared/jobs/social-posts.job.ts`: shared specs `social.connection-ready` `{ orgId, platform }` and `social.post-sweep`.
  Queued from `instagram-connect.service` (the connect transaction) and `whatsapp-setup.service` (`endSetup`'s transaction);
  `channels.maintain` queues the sweep daily.
- `server/social/post-publish.service.ts`: `publishDue` holds a post more than 6 h late (`LATE`, post → SAVED) and, after
  taking it, a caption with a stale drafted price (`HELD_PRICE`, all but a story) unless `priceAcceptedVersion` equals the
  run's version; each hold emits one `post-held` in its transaction. `sweep()` re-enqueues lost due jobs.
- `server/social/post-release.service.ts`: `offer` (the connection-ready handler), `release` (bulk, per post at the version
  read, Saved posts only), `releaseWithCaption` (Update price on a held post), `stillHeld` (registered for `post-held`).
- `server/social/post-sweep.ts`: `sweepAfter`, queued 15 min after each post's time by schedule and release.
- `POST /api/org/[orgId]/posts/release` (`postReleaseSchema`); `postsRead.waiting(orgId)` → `PostWaitingDTO[]`.
- Migration `20261201140000_post_waiting`: `Post.priceAcceptedVersion`, `PostDestination.offeredAt`, states widened, partial index.

## Seams for the next units
- **post-composer U4 (UI):** Saved tab rows: Post now / Schedule call the release route with destination ids;
  "Check price" → `POST …/caption/price` (Update price) or release with `asIs: true`; "Held" (LATE) → release.
  Counts and "N posts waiting" from `postsRead.waiting`. A waiting place on a still-SCHEDULED post is edited, not released.
  Copy for the LATE row is in ux.md; `POST_COPY.notConnected` / `notReleasable` are the release refusals.
- **social-home U1, connect cards:** `postsRead.waiting(orgId)` (`posts`, `offered` per kind).
- The `post-held` bell item links to the shop's home until the Posts page exists (kind-view).

## Surprises
- No free schedule slot (`JOBS_MAX_SCHEDULES`): the sweep rides `enqueueLater` per post plus the daily maintain.
- Older tests called `publishDue` with the real clock on 28 Nov posts; the late hold now holds them, so
  `post-scheduling.test.ts` pins `AT_SIX`. `publishDue` answers `{ stale, settled, held }`.

## How to verify
`env -u MIGRATE_DATABASE_URL -u CREDENTIAL_KEYS DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci npx vitest run tests/integration/post-waiting.test.ts tests/integration/post-scheduling.test.ts tests/integration/instagram-connect.test.ts tests/integration/whatsapp-setup.test.ts`, then `npm run gate`.
