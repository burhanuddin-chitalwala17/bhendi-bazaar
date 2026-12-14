# TRD — voice-input

- **Status:** Accepted — by the owner, 2026-12-14
- **Domain:** content (the private voice store, the transcription purpose), listing (where the words go), catalog (the product a note belongs to)
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-14
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [ux.md](ux.md) (signed off 2026-12-13),
  [../hld.md](../hld.md) D4, D5, D6, D12, D13, [../decisions.md](../decisions.md),
  [../ai-listing-assist/trd.md](../ai-listing-assist/trd.md), [../listing-chat/trd.md](../listing-chat/trd.md),
  [../listing-drafts/trd.md](../listing-drafts/trd.md), ADR-0038, ADR-0089

> Technical approach and decisions. No code — references to existing code only, to justify a decision.
> New files are named without their top folder (`server/`, `src/`, `tests/`, `scripts/`), as they do
> not exist yet; existing files carry their full path. Built after sale-preview (programme Q1); it
> needs ai-listing-assist (the port, the guard) and listing-chat (the chat's boxes and numbers card).

## Approach
A voice note is never a media asset (hld.md D12). The phone records into the box itself, keeps the
recording in its own offline store until it is uploaded, and uploads it straight to a second, private
bucket through a short-lived signed link. A worker job writes it out through the writing port's
`VOICE_TRANSCRIBE` purpose at the standard tier (Q15), deletes the recording, and holds the words
only until the box that asked for them receives them (Q17). The words are then plain text in the
box: used exactly as typed words are (R4), so the suggestion, the chat's reading and the numbers card
need nothing new. What it costs is ledgered and guarded like every AI call.

## First check: the price (Q5 — decided here)
Google's pricing page (aistudio.google.com/docs/pricing, read 2026-12-13) has no separate audio row
for `gemini-3.8-flash`: audio is billed at the input rate, $0.75 per million tokens until 2026-12-31
and $1.50 from 2027-01-01, with output at $3.75 then $7.50. Gemini counts audio at 32 tokens a
second (Google's audio guide), so a two-minute note is about 3,840 tokens. **Worst case at 2027
prices:** input 3,840 + a 600-token prompt; output capped at 2,048 tokens (a two-minute note is
about 1,500 characters, and Indian scripts can take a token a character), thinking included — about
$0.022, **about ₹1.9 a note**, at the standard tier (Q15 overrode the half-price tier Q5 assumed).
U1's live call confirms the audio token rate from the reply's usage before the price rule is written.

## Prior art
- **WhatsApp voice messages and Google's Gboard voice typing**: record in place, send or bin, the
  words land where the cursor was. Followed (Q6, Q7); departed from in that ours is written out by
  the server, so it works on any keyboard, in five languages, mixed.
- **Signed-URL direct upload to object storage** (S3 / R2 presigned PUT): the server never streams
  the bytes; a short-lived link grants one write. Followed, as today's media upload does
  (`presignUpload`, `server/catalog/object-store.ts`), but to a bucket of its own.
- **Data minimisation for voice** (Google Assistant and Alexa delete-after-processing options; GDPR
  storage limitation; India's DPDP Act 2023 "erase when the purpose is served"): the recording is
  deleted once written out, the words once delivered. Followed (Q2, Q17), with a bucket lifecycle
  rule as a backstop.

## Technical decisions
- **D1 — A private store, in content (hld.md D12; R6, A6).** `content/voice/voice-object-store.ts`
  (new), a second R2 bucket with its own credentials (`VOICE_R2_BUCKET`, `VOICE_R2_ACCESS_KEY_ID`,
  `VOICE_R2_SECRET_ACCESS_KEY`, on `R2_ENDPOINT`'s account) and **no public domain**: it exposes only
  `presignVoiceUpload` (a 10-minute PUT link for one key, with the content type signed),
  `headVoice`, `readVoice` (for the job, refusing past 3 MB) and `deleteVoice`. A signed PUT cannot
  fix a size on R2 — catalog's `presignUpload` says it cannot sign `Content-Length`
  (`server/catalog/object-store.ts`), and R2 has no POST policy
  (developers.cloudflare.com/r2/api/s3/presigned-urls/) — so the size is enforced after upload (D3).
  Keys are random (`voice/{noteId}`), never a product id. It is not catalog's object store, so no
  media-library read, listing or URL helper can reach it; `tests/unit/module-boundaries.test.ts`
  keeps `content/voice/` out of every other domain's imports. The bucket carries an R2 lifecycle rule
  deleting any object under `voice/` after one day (video-input adds its own prefixes), so a note whose job never ran is still gone
  (`docs/OPERATIONS.md` gains the bucket's setup).

- **D2 — The note and its state [MIGRATION].** A `VoiceNote` table owned by content
  (`content/voice/voice-note.repository.ts`): `id`, `orgId`, `userId`, `productId` (text, no foreign
  key: the words outlive nothing and are purged, D6), `box` (closed set `NOTES`, `CHAT`, `ANSWER`),
  `factKey` (for `ANSWER`), `mime` (closed set `audio/webm`, `audio/mp4`, `audio/ogg`), `durationMs`,
  `state` (`WAITING_UPLOAD`, `QUEUED`, `WRITING`, `DONE`, `FAILED_PASSING`, `FAILED_FINAL`,
  `REFUSED`), `claimedAt` (D4's lease), `failure` (closed set: `NOTHING_HEARD`, `TOO_NOISY`,
  `UNAVAILABLE`, `LIMIT`, `TOO_LARGE`), `writingId`, `text`, `numbers` and `partial` (the written-out
  words, the numbers heard and whether some was not made out, held only until delivered),
  `contactHeard` (boolean, Q13), `createdAt`, `deliveredAt`. Indexes `(productId, box, factKey,
  state)` for a box's lookups and `(state, createdAt)` for the purge. Every query is scoped by
  `{ id, orgId, productId }`; a note of another shop or product reads as not found.

- **D3 — Recording and uploading (R1, R2, R9, A1–A3, A9; Q1, Q6, Q10, Q11, Q14).**
  - **On the device.** The microphone sits in the box it is for (R1, Q6; V1). `useVoiceRecorder`
    (`components/listing/voice/`) uses `MediaRecorder`, choosing the type with
    `MediaRecorder.isTypeSupported` — `audio/webm;codecs=opus` first (Android's Chrome, and Safari
    from 18.4), then `audio/mp4` (AAC, older Safari) — stops itself at two minutes (Q1), and shows the
    time and a level meter from an `AnalyserNode`. A call, a locked screen or another app
    (`visibilitychange`, the recorder's `pause`) stops and keeps it (Q10); leaving the page asks
    "Discard your voice note?". U3 confirms both types on a real iPhone.
  - **Kept on the phone.** On send, the recording goes into the offline database of listing-drafts
    (`lib/offline/draft-store.ts`), a `voiceNotes` store keyed by user, product and box (Q11): kept
    until its words arrive, for Try again after a passing failure (Q14), and deleted after 7 days,
    when the product is removed, or after a final failure. **A shared phone:** one
    `clearOfflineStores()` (`lib/offline/`) is called by both sign-out buttons
    (`src/components/layout/SignOutButton.tsx`, `src/components/layout/navbar/ProfileMenu.tsx`), and,
    since an expired session runs neither, every open of the store first drops `voiceNotes` whose
    `userId` is not the signed-in user's and anything older than 7 days. Another device sees nothing
    of it.
  - **To the server.** `POST /api/org/[orgId]/products/[id]/voice-notes` (box, fact key, mime from
    D2's set, duration ≤ 120,000 ms, bytes ≤ 3 MB, as declared) reserves through the guard (D5) and
    returns the note id and its upload link; the device PUTs the bytes, then `POST
    …/voice-notes/[noteId]/uploaded` reads the object's `HEAD`: over 3 MB or another type, it is
    deleted and the note ends `FAILED_FINAL` with `TOO_LARGE`, its reservation released; otherwise the
    note is `QUEUED` and the job enqueued in the same transaction. Offline, the note waits in the store
    and goes when the product is next opened online by that user on that phone (Q11). On a new product
    with no draft yet, sending a note is a first change and makes the draft first (listing-drafts R1).
  - **Retry (Q16).** Try again is offered only on `FAILED_PASSING`; it makes a new note from the
    phone's copy, with its own id and subject (D4). A note still `QUEUED` or `WRITING` is waited for,
    never doubled.

- **D4 — Writing it out (R3, R5, R7, R10; Q3, Q13, Q15, Q18) — the job.** `content.voice-transcribe`
  (`shared/jobs/voice-transcribe.job.ts`, new, registered beside the other specs; handler in
  `content/voice/voice.jobs.ts`, grouped by org, priority above bulk's, below payments'):
  1. **Claim with a lease:** `QUEUED` → `WRITING` with `claimedAt`, in a short transaction; a
     `WRITING` note whose lease (5 minutes) has run out may be claimed again by a redelivery; any
     other state ends the job.
  2. Read the object and send it as it is: Gemini's audio input takes `audio/webm`, `audio/ogg` and
     `audio/m4a` (Google's audio guide, aistudio.google.com/docs/audio, read 2026-12-14), so a WebM note goes as WebM and
     an MP4 note is declared `audio/m4a`. No conversion, so nothing of catalog's transcoder is used;
     U1's live call confirms both types.
  3. Call `VOICE_TRANSCRIBE` (standard tier, the audio inline, well under the 20 MB request limit)
     through the port. Its subject is `voice:{noteId}`, attempt 1, and the purpose declares its
     idempotency inputs as the note id and object key, not the audio — the reservation is made at
     create, before any audio exists (D5) — so each note, and each Try again, is its own key, and a
     redelivery replays the settled row. The reply schema: `text` (what was said, in the language and
     script spoken, Q3), `language` (the closed set of listing-chat D4), `heard` (`SPEECH`, `PARTIAL`,
     `NOTHING`, `NOISE`), and `numbers` (listing-chat D4's `NUMBERS` shape: price, MRP, stock, weight
     as digits, each with `perSet`). Parsed per field: `text` within 2,000 characters (Q12); a number
     without digits dropped.
  4. **Contacts (Q13; ADR-0089 decision 4's exception).** The transcript goes back only to the
     seller's own box, so it is **marked, not stripped**: the port's purpose declares
     `stripContacts: false` and the stripper reports `contactHeard` without removing. Wherever the
     words are then used — the suggestion's notes, the chat's read — they are model input, and every
     reply of those purposes is stripped as ever, so a spoken number never reaches a suggestion (R7,
     A7).
  5. Write `text`, `numbers`, `partial` (`heard: PARTIAL`, V4 Partial), `contactHeard` and `DONE`,
     then delete the object (D1). `NOTHING` or `NOISE` → `FAILED_FINAL` with its reason and the object
     deleted (R10, Q14). Service unavailable or the job's final attempt exhausted (`finalAttempt`) →
     `FAILED_PASSING`, object deleted (the phone keeps its copy).
  The job does not ask the guard again: the note was checked and reserved at create, so a feature
  switched off meanwhile lets it finish and the words land (ux.md V3 Refused; ai-listing-assist Q33).

- **D5 — Money and the switch (R11, A11; Q8; programme Q30, Q38, Q41).** A note is one `Writing`
  row in money, never a product (as `ANSWER_READ` and `CHAT_READ`). The create route reserves through
  ai-listing-assist's guard (`reserve` under `lockShop`, at the first check's worst case, about ₹1.9),
  so a note that cannot be paid for is refused before the phone uploads anything; the job settles the
  row. A reservation never left behind: `content.private-media-purge` (D6) releases — settles to nothing — the
  reservation of a note still `WAITING_UPLOAD` after 10 minutes (its link has expired) and deletes the
  note. The microphone is offered only when the box's words can then be read (Q8): it reads
  ai-listing-assist's usage (`GET …/assist/usage`) — paused, feature off, or a new product past the
  day's 50 — and says why in the box's own words. Only the create route is `{ feature: AI_LISTING }`;
  `uploaded` finishes what create paid for and is core, so a feature switched off between the two
  still lets the note through (as D4).

- **D6 — Where the words land (R3, R4, A2, A4, A5; Q7, Q9, Q17, Q18, Q19).** The device that sent the
  note reads `GET …/voice-notes/[noteId]` — its state only — every 2 seconds while the box shows
  "Writing out your note…" (about 10 reads a note), then every 15 seconds from the 60th read while
  the box is open, as V3 Slow stays until the job answers. On `DONE` the device calls `POST
  …/voice-notes/[noteId]/delivered`, a compare-and-set on `deliveredAt IS NULL` that returns the words
  and numbers and clears them, so two devices never both receive them; the words go after what is
  typed in the box, on a new line (Q7), marked "From your voice" (with V4 Partial's line when
  `partial`). A page left meanwhile (Q17): opening the product, the box asks `GET
  …/voice-notes?box=&factKey=` for notes `DONE` and undelivered, from any device of anyone who may edit
  it, and delivers them the same way. Clearing the words also clears the `Writing` row's stored reply
  (content's writing repository), so the ledger keeps the call's cost, tokens, language and
  `contactHeard`, never what was said. A daily schedule (`content.private-media-purge`, which video-input extends; it is the fifth schedule, so U2 raises `JOBS_MAX_SCHEDULES` in `server/shared/jobs/jobs.config.ts` from four to five with its idle estimate) does the same for anything
  undelivered after 7 days, moves a `WRITING` note whose lease ran out an hour ago to
  `FAILED_PASSING`, releases stale reservations (D5), and deletes rows older than 30 days.
  **Numbers (Q9, Q18):** in the notes box of the form only, "We heard some numbers — check them:"
  rows, built with listing-chat's numbers card (the set-or-each and unusual-price rules of
  listing-chat D7); only the seller's Yes fills a field, through the form's save. In the chat, the
  words are sent as the seller's message and read by `CHAT_READ` as typed ones are, numbers included;
  in a card's Other box the numbers are not used. **While waiting (Q19):** Write it for me, Add photos
  and send all work; Write it for me uses the box as it is now.

- **D7 — The team (ux.md's note on listing-drafts S9).** The admin's product form shows the same
  microphone; its twins of D3's and D6's routes under `/api/admin/products/[id]/voice-notes/…` count
  against the product's shop as ai-listing-assist Q37 does. ADR-0063's registry excludes `/api/admin`.

- **D8 — The microphone refused (R8, A8).** When `getUserMedia` is refused or absent, V5 shows how to
  allow it on Android's Chrome and iPhone's Safari, and that typing and the keyboard's own microphone
  still work. No server call.

- **D9 — The privacy notice (R12, A12).** ai-listing-assist's W8 paragraph on the policies page gains
  ux.md V6's sentence on spoken notes, before release.

## Hazards
- **H1 — A recording or its words outlive their use.** Answered by D4 (deleted when written out or
  failed), D1's one-day lifecycle rule, D3's phone store limits and shared-phone sweep, D6's delivery
  and purge, which clear the ledger's reply too.
- **H2 — Someone else hears a note.** Answered by D1: a private bucket, random keys, signed links of
  ten minutes, no media-library path; D2's scoped queries; the words readable only by the shop's
  members and the team, and delivered once (D6).
- **H3 — A spoken phone number reaches buyers.** Answered by D4.4: every reply that can reach a
  listing is stripped.
- **H4 — A note is paid twice, or never settled.** Answered by D3's retry rule, D4's key per note, its
  lease and claim, and D5's release of stale reservations.
- **H5 — A large upload.** Answered by D3: duration and bytes checked at create, the object's real
  size read at `uploaded` and refused past 3 MB, `readVoice`'s cap, and D1's lifecycle rule for
  anything left. A seller could still put up to the link's ten minutes' worth into the bucket; it is
  private, deleted within a day, and costs storage only.

## Packages
None. `MediaRecorder` and `AnalyserNode` are the browser's.

## UI approach
Screens, states and words are ux.md's (V1–V6). Rules: [src/components/CLAUDE.md](../../../../src/components/CLAUDE.md).
- **Per form factor (ADR-0050).** The same in-box recorder at every size; the button keeps a 44-pixel
  target on a phone. V5 is a bottom sheet becoming a centred `FormDialog` from `md:`.
- **Rendering.** All client leaves inside the existing client form and chat.
- **Behaviour.** `components/listing/voice/voiceApiClient.ts` (new). Hooks: `useVoiceRecorder` (the
  recorder, its limit and interruptions), `useVoiceNotes` (upload, offline queue, polling, delivery,
  retry), `useHeardNumbers` (the rows under the box). A `VoiceBox` wrapper adds the microphone to the
  notes box (ai-listing-assist's `AssistPanel`), the chat's message box and the card's Other box.
- **Surfaces.** Existing primitives; listing-chat's `NumbersCard` rows; `FormDialog` for V5. No new
  token. Words in `components/listing/voice/voice-copy.ts` (new) and the privacy copy.

## Gates touched
- `one-repository`: `VoiceNote` → `voice-note.repository.ts`; the ledger's reply cleared through
  content's writing repository.
- `module-boundaries`: content's surface gains `voice/voice.service` (create, uploaded, state, list,
  delivered) and nothing of the object store; no domain imports `content/voice/voice-object-store`.
- `generation-vendor-boundary`: `VOICE_TRANSCRIBE` names no provider outside `writing/adapters/`.
- `feature-registry`: create `{ feature: AI_LISTING }`; `uploaded`, the state read, the list and
  `delivered` core, with the reason "Finishing a note already paid for", as image enhancement's queued
  work; the two jobs in `JOB_FEATURES` — transcription naming `ai_listing`, its `how` "Work already
  queued finishes; the note was paid for at create", the purge core. ADR-0063's rate-limit registry
  excludes `/api/org` and `/api/admin`, so no entry there.
- `route-reachability` / `portal-boundary`: the routes and admin twins, with their callers.
- Copy scan (ADR-0067): every word in `voice-copy.ts`.

## Data model
[MIGRATION] U1: `VoiceNote` and its enums. Additive. No change to media tables.

## API / contract changes
[CONTRACT] `docs/contracts/content.md`: `VoiceNoteDTO`, the create, uploaded, state, list and
delivered bodies, purpose `VOICE_TRANSCRIBE`, its `stripContacts` and idempotency declarations.

## Test plan
Cross-referenced to docs/TESTING.md; each name carries its A id.
- **Unit:** reply parsing — `heard` values including `PARTIAL`, text over 2,000 cut, numbers without
  digits dropped (A5, A10); contacts marked, not stripped, for this purpose only (A7, D4.4); the
  recorder's type choice, WebM first (D3).
- **Integration (disposable database, port and bucket stubbed):** create refuses over two minutes or
  3 MB, and when the guard cannot pay or the feature is off (A3, A11); uploaded refuses an object over
  3 MB, deletes it and releases its reservation (H5); uploaded enqueues one job; a stubbed transcript
  lands `DONE`, the object is deleted and no media asset exists (A2, A6); a redelivered job pays once,
  and a job dying after its claim is taken over after the lease (H4); two notes on one product are two
  keys (D4); "nothing heard" → `FAILED_FINAL`, object deleted (A10); Try again only after
  `FAILED_PASSING` (Q16); delivered returns the words once to two racing devices and clears them and
  the ledger's reply; undelivered words are found from another device and purged after 7 days (Q17,
  H1); a note left `WAITING_UPLOAD` is released and deleted by the purge (D5); the feature switched off
  after `uploaded` still lands the words (ux.md V3); a stubbed suggestion from a note with a phone
  number returns no number (A7); the same words typed and spoken give the same suggestion request
  (A4); another shop's note reads as not found (H2).
- **Component:** the microphone sits in each of the three boxes (A1); the box becomes the recorder,
  sends itself at two minutes, the bin restores the box (A2, A3); offline note queued and sent when
  online (A9); a store opened by another user is emptied of the last user's notes (D3); blocked
  microphone shows V5 (A8); numbers rows confirm "₹150?" in the form only (A5); paused shows the
  explanation (A11).
- **Live check (U1):** one recorded Gujarati note (WebM) and one Hinglish note (MP4 as `audio/m4a`)
  through the real model; token usage per second recorded in `docs/INTEGRATIONS.md`.
- **Verified manually at 360px on Android's Chrome and iPhone's Safari, then 768px and 1280px:** every
  V1–V6 row; A12's notice.

## Delivery
Built after sale-preview (programme Q1); it needs ai-listing-assist U7, bulk-photo-drop U6
(`QuestionCard`) and listing-chat U6.
1. **U1 — after sale-preview U6. [MIGRATION] [CONTRACT]** The private store, `VoiceNote`, the create,
   uploaded, state, list and delivered routes and their admin twins, the guard's reservation, the
   live audio check (D1–D3's server, D5, D7's routes). Files: `content/voice/voice-object-store.ts`,
   `content/voice/voice-note.repository.ts`, `content/voice/voice.service.ts`, `content/voice/voice.types.ts`,
   `lib/validation/schemas/voice-note.schema.ts` (all new), `prisma/schema.prisma`, migration, routes
   under `src/app/api/org/[orgId]/products/[id]/voice-notes/` and under
   `src/app/api/admin/products/[id]/voice-notes/`, `server/subscriptions/feature-registry.ts`,
   `tests/unit/module-boundaries.test.ts`, `docs/OPERATIONS.md`, `docs/INTEGRATIONS.md`,
   `docs/contracts/content.md`.
2. **U2 — after U1. [CONTRACT]** The transcription job with its lease, `VOICE_TRANSCRIBE` and its
   declarations, contacts marked, deletion, the purge job (D4, D6's server). Closes A2, A5–A7, A10
   server side. Files: `content/voice/voice.jobs.ts` (new), `shared/jobs/voice-transcribe.job.ts`
   and `shared/jobs/private-media-purge.job.ts` (new), `server/shared/jobs/jobs.registry.ts`,
   `server/shared/jobs/index.ts`, `server/shared/jobs/jobs.config.ts`, `content/writing/writing.types.ts`, `content/writing/registry.ts`,
   `content/writing/prompts.ts`, `content/writing/reply.ts`, `content/writing/contact-stripper.ts`,
   `content/writing/writing.repository.ts`, `content/writing/adapters/gemini.ts`,
   `server/subscriptions/feature-registry.ts`, `tests/unit/feature-registry.test.ts`,
   `docs/contracts/content.md`.
3. **U3 — after U2.** The recorder in the notes box, the phone store and its sweep, upload, polling,
   delivery and retry (V1–V4 in the form; D3, D6). Closes A1–A3, A9 on screen. Files:
   `components/listing/voice/` (new: `VoiceBox.tsx`, `useVoiceRecorder.ts`, `useVoiceNotes.ts`,
   `voiceApiClient.ts`, `voice-copy.ts`), `lib/offline/draft-store.ts`, `lib/offline/clear.ts` (new),
   `src/components/layout/SignOutButton.tsx`, `src/components/layout/navbar/ProfileMenu.tsx`,
   `components/shared/forms/product/AssistPanel.tsx`.
4. **U4 — after U3.** The chat's and the card's boxes, heard numbers, the blocked-microphone sheet,
   the admin form, the privacy sentence (V4's numbers, V5, V6; D6's numbers, D7–D9). Closes A4, A5,
   A8, A11, A12 on screen. Files: `components/listing/voice/` (`useHeardNumbers.ts`,
   `AllowMicrophone.tsx`), `components/listing/chat/ChatScreen.tsx`,
   `components/listing/QuestionCard.tsx` (bulk-photo-drop U6), the admin product form, the policies
   page copy.

## Open questions
None. Q5 is decided by the first check above.
