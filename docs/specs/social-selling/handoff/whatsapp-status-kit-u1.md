# whatsapp-status-kit unit 1: plug, rendition, due event

- **Status:** done
- **Commit:** `whatsapp-status-kit unit 1: Status plug, 9:16 picture, due alert, posted/skipped [CONTRACT] [MIGRATION]`
- **Verified:** 2026-11-30

## What landed
- `server/social/status-handoff.plug.ts`: the WA_STATUS plug. No connection needed (Q7). It accepts every shape except MIXED, so a carousel is accepted (Q10). At due time it makes each picture as the `whatsappStatus` rendition and answers `ready`. A deleted or unready asset fails `MEDIA_MISSING` and is not retried.
- `server/catalog/media.ts` and `server/content/renditions.service.ts`: the `whatsappStatus` surface, 1080×1920 JPEG. A new `plainFill` fit centres the whole picture on white (Q2).
- `server/social/post-publish.service.ts`: on `ready`, one transaction settles READY and emits `post-due` (facts `postId`, key `post-due:<destinationId>`). If the claim was already lost, no event is emitted. Each post gets one email (Q13).
- `server/social/status-handoff.service.ts`:
  - `read`, which returns `missed` (Ready 24 h after `scheduledAt`, Q12) and `dueAt`.
  - `markPosted` and `markSkipped` (READY → PUBLISHED | SKIPPED, `markedById`; 409 when not Ready, 404 for another shop).
  - `stillDue` for the bell, registered in `server/notifications/still-open.registry.ts`.
- `POST …/posts/[id]/status/posted` and `…/skipped`, with no body and gated by Social selling. Matching `postsApiClient.markStatusPosted` and `markStatusSkipped` calls.
- Migration `20261130120000_status_skipped` widens the state CHECK. `SKIPPED` is placed in the worst-destination order.
- The plug is imported by `worker/main.ts` and the schedule route.

## Seams for unit 2 (handoff page and QR)
- **Page data:** `statusHandoffService.read(orgId, postId)` gives the state, missed and due time. For each picture, `renditionUrl(orgId, assetId, "whatsappStatus")` finds the JPEG made at due time; there is no column for it (Q11). A video's file is its largest stored MP4 (`mediaAssetService.assetDetail(...).asset.renditions[0]`).
- **Buttons:** `postsApiClient.markStatusPosted` and `markStatusSkipped` back "I've posted it" and "Mark as skipped". Both answer `{ status }`.
- **Email link:** the `post-due` email already links to `ROUTES.org.postStatus`, which unit 2 must create.
- **Several due at once:** journey 2's "1 of n" stepper should list every READY WA_STATUS of the shop. The emails stay one per post (Q13).
- **Q2:** still `decided`; the sharing half is unit 2's. Q4 is also still `decided`: its Not posted / Mark as skipped UI is unit 2's.

## Surprises
- Postgres stopped mid-session. `service postgresql start` fixed it.
- The fake WA_STATUS plug in `post-scheduling.test.ts` now causes `post-due` events. Its afterAll deletes them.

## How to verify
- `npx vitest run tests/unit/status-handoff-plug.test.ts`
- `tests/integration/status-handoff.test.ts` on `bhendi_bazaar_ci`
