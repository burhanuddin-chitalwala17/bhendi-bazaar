# Handoff — voice-input U3 (the recorder in the notes box, the phone store, delivery and retry)

- **Written:** 2026-12-20, lane 2, branch `ai-listing-lane2`. Local build mode: committed, never pushed. UI only; no migration, no contract change.
- **State:** done. Q1 (device stop), Q6, Q7, Q10, Q11, Q14, Q16, Q19 `implemented (unit 3)`. A1-A3, A9 on screen in the form's notes box.
- **Lane note:** `useAssistFlow` returns four more fields (`orgId`, `team`, `enabled`, `online`, `prepare`); `AssistPanel` renders `VoiceBox` in place of its textarea. Expect conflicts in ARCHITECTURE counts, `Verified` dates.

## What shipped
- `components/listing/voice/`: `VoiceBox` (renders), `useVoiceBox` (the box's whole voice: recorder + notes + mark + refusals), `useVoiceRecorder` (MediaRecorder, clock, level, 2-minute stop, interruption keeps), `useVoiceNotes` (phone store, create/upload/uploaded, poll 2 s then 15 s, delivered once, Try again, Q17 pickup), `useRecordingLeaveGuard`, `useSignedInUser`, `voice-copy`, `voice-recorder`, `voice-text`.
- `lib/offline/draft-store.ts`: `voiceNotes` table (DB version 2), `createVoiceStore` that sweeps other users' and 7-day-old notes on every call; `lib/offline/clear.ts` called by both sign-out buttons.
- `voice.constants.ts` (crypto-free) so the browser bundle never imports `node:crypto`.

## Behaviour to know
- The microphone is absent when nobody is signed in or the form is read-only. The standing refusal (paused, off, over limit) is read from `usage.standing`, in `assistRefusalMessage`'s words plus "You can still type...".
- A new product with no draft: the note waits under `new:{orgId}` ("saved on this phone... add a photo or a name") and goes when the first save makes the draft (`ensure` = the assist flow's `prepare`).
- Blocked microphone: one line with Try again and Type instead; the per-browser sheet is U4 (V5).
- Not built (U4): numbers rows ("We heard some numbers"), the chat and card boxes, V5 sheet, the Q12 counter inside the chat. Over 2,000 characters the box shows the counter line and Write it for me says "Shorten your note..."

## Only a phone can confirm
Real `MediaRecorder` output (WebM on Android Chrome, MP4 on older Safari), the browser's microphone prompt, the level meter and "can't hear you" line (no AudioContext in jsdom: silence detection is untested), a call or locked screen stopping the recording, IndexedDB blobs on iOS. Phone width (390px) was not viewed: no `.env.local` or sign-in here.

## Verify
`npx vitest run tests/unit/voice-box.test.tsx tests/unit/voice-text.test.ts tests/unit/draft-store.test.ts tests/unit/sign-out-clears.test.tsx tests/unit/assist-form.test.tsx`.

## For U4
`useVoiceBox` takes `box` and `factKey`; the chat and card boxes reuse it with their own `onWords`. Heard numbers arrive in `useVoiceNotes`'s `onWords` (`VoiceWords.numbers`), which `useVoiceBox` currently drops.
