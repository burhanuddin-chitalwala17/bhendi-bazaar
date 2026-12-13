# connect-whatsapp unit 2 — setup job and health

- **Status:** done
- **Commit:** `connect-whatsapp unit 2: setup job and health …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q26–Q31 added; Q5 implemented. Q8 and Q17 stay decided (the card and the spending-limit step are later units).

## What changed
- `server/channels/whatsapp-setup.service.ts`: runs `channels.whatsapp-setup` (handler in `channels.jobs.ts`).
  - Steps, each marked on the row (`setupCursor`): subscribe → contact sync (coexistence only) or register (new number only, PIN sealed once) → health read.
  - It ends `CONNECTED` with `healthJson`, queueing `campaigns.submit-starters` and `channels.catalogue-begin` in the same transaction.
  - A 190 ends it `NEEDS_RECONNECT`, and the shop is told once.
  - A refusal, or a temporary failure 30 minutes after the pop-up, ends it `SETUP_FAILED`: unsubscribed, holding no token and no number. The daily pass ends a setup still running after 6 hours.
- `whatsapp-connection.service.ts`: the daily WhatsApp pass from `channels.maintain` (health read, 190 → Needs reconnecting, re-seal, `endStuck`), plus `refresh(connectionId)`.
- `connection-health.service.ts`: every turn to Needs reconnecting (WhatsApp, Instagram's daily pass and deauthorize, account notices) emits `connection-needs-you` in the same transaction. Its still-open check is registered in `server/notifications/still-open.registry.ts`.
- `providers/meta/whatsapp-number.ts`: subscribe and unsubscribe, `smb_app_data` contact sync, register, and the health read (`primary_funding_id` stands for "payment set", Q28, unverified).
- `server/shared/jobs/whatsapp-handoff.job.ts`: the two shared job specs, `{ orgId, connectionId }`. **They have no handlers yet** (Q31).
- Migration `20261201090000_whatsapp_setup` adds `setupCursor`, `contactSyncStartedAt`, `registeredPinSealed` and `healthJson`. A `SETUP_FAILED` row now holds no token and leaves the one-shop indexes; event routing ignores it too.
- `claimWhatsApp` resets the four setup columns, so every connect starts setup from the first step.
- `forRead` and `syncOf` moved to `channel-connection-passes.repository.ts`, to keep the one writer under 25 KB.

## Seams for the next units
- **connect-whatsapp U3 (card):**
  - Read `healthJson` with `numberHealth` (`NUMBER_QUALITY` is a closed set) and `CONNECTION_ERROR.SETUP_FAILED`; its copy is already in `channel-copy.ts`.
  - Status, check-now and disconnect routes are yours. Disconnect must unsubscribe before deleting the token (D7).
  - Reuse `whatsappConnection.refresh` for Check now.
- **whatsapp-sending U3 and whatsapp-catalogue U2:** register handlers for `campaigns.submit-starters` and `channels.catalogue-begin`. On landing, ask once for every Connected number, since jobs queued before then die after 12 retries (Q31).
- **post-composer U3:** emit `connection ready` where `whatsapp-setup.service` turns the number Connected, inside its transaction.
- **consent-core:** the contact sync is started here; Meta's `smb_app_state_sync` events arrive as `contact-change` facts.

## Surprises
- Rebased over inbox-instagram U2, instagram-publishing U2 and consent-core U2. Instagram publishing's `lostAccess` was moved onto `connectionHealth.lost`. `still-open.registry.ts` is recorded in `file-cohesion.test.ts`: it now reaches channels, inbox and social.
- A coexistence twin that finds a fresh sync claim waits for the queue's retry. A claim more than a minute old with no step marked counts as asked (Q30).
- The full integration run fails 7–11 files, a different set each run, with or without this unit (it was checked on the base commit). Each passes alone; these are the order-dependent suites already noted in `build-handoff.md`.

## How to verify
`env -u MIGRATE_DATABASE_URL -u CREDENTIAL_KEYS DATABASE_URL=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci npx vitest run tests/integration/whatsapp-setup.test.ts tests/integration/meta-callbacks.test.ts tests/integration/whatsapp-signup.test.ts` (47 tests), then `npm run gate`.
