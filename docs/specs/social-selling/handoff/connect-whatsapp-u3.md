# connect-whatsapp unit 3 — card states, checklist, disconnect

- **Status:** done
- **Commit:** `connect-whatsapp unit 3: WhatsApp card …` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q32–Q36 added; Q8 and Q13 implemented. Q17 (the spending-limit sheet) and Q21 (Full for now) stay open to later units.

## What changed
- `server/channels/whatsapp-card.ts` (pure): the card from the shop's row — Not connected (a `SETUP_FAILED` row says so and offers Try again), Setting up, Connected, Needs reconnecting. The number is masked on the server (`maskNumber`); health is parsed with `numberHealth`, an unreadable one shows no line.
- `CARD_STATE.SETTING_UP`, `WhatsAppCardDTO`, `WhatsAppCardFacts`; `ChannelsOverviewDTO.whatsapp`. `overview(orgId, now, facts)` takes the checklist's outside facts.
- `social/checklist.ts`: `WHATSAPP_STEP`, `whatsappChecklist`; `ChecklistStepDTO<S>` is generic and the ordering is shared with Instagram's.
- `channels.dal.ts` reads campaigns' `limitSet` and automations' `enabled` for the checklist (Q32); a failed read leaves the step unticked.
- `whatsappConnection.settingUp`, `.check` (Check now, one-minute gap as Instagram's), `.disconnect` (unsubscribe with the token first, best effort; then token and PIN deleted in one transaction with the audit row; never deregisters).
- `channelConnectionRepository.disconnect` now also clears `registeredPinSealed` (every channel; null elsewhere).
- Routes: `GET|DELETE /api/org/[orgId]/channels/whatsapp/connection`, `POST …/connection/check`; registered in `feature-registry.ts`.
- UI: `whatsapp-card.tsx`, `whatsapp-card-actions.tsx`, `whatsapp-setting-up.tsx` + `useWhatsAppSetupPoll.ts` (3 s poll, redraw when setup ends, 3 s / 60 s lines), `WhatsAppResultNote`, WhatsApp lines in `DisconnectDialog`, the card after Instagram's in `ChannelCardList` (leaves Coming soon once open), copy in `channel-copy.ts` (`WHATSAPP`, `WHATSAPP_RESULT_NOTE`, Meta URLs).

## Seams for the next units
- **whatsapp-sending (limit sheet):** make Spending limit's row open the sheet: give it an `open` in `whatsapp-card.tsx`'s `rows`, and a main action in `whatsapp-card-actions.tsx` when it is next.
- **whatsapp-catalogue / campaigns:** set `catalogueDone` and `templatesApproved` (now always false in `whatsapp-card.ts`), and pass counts for "N items to settle" / "N in review" (the WAITING tick and `WHATSAPP.waiting` are ready).
- **social-home U1:** `overview().whatsapp` is the card's read model.
- Home's dashboard banner does not list WhatsApp needing reconnect (`socialAttention` is Instagram's); the hub's `connection needs you` tells the shop (Q29).

## Surprises
- `channel-connection.repository.ts` sits at 25,594 bytes of the 25 KB limit: two comments were shortened to fit one line. The next write there needs a split.
- No close hooks exist for D7 (Q34).
- Disconnect re-reads the row under `lockSecrets` and refuses if a sign-up replaced the token meanwhile (review finding). Instagram's disconnect has the same gap, unfixed.
- The setup poll counts from `connectedAt`, so a reload mid-setup still shows the Slow line on time.

## How to verify
`npx vitest run tests/unit/whatsapp-card.test.tsx` (25) and `npx vitest run tests/integration/whatsapp-disconnect.test.ts` (7), then `npm run gate`. On the preview, with `SOCIAL_CONNECT=whatsapp`: Channels → WhatsApp card after Instagram.
