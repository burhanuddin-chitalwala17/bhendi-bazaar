# ai-listing — where planning stands and what comes next

- **Verified:** 2026-12-23
- **Branch:** `ccr-4b1a676a-hyk21k`. All of the programme's planning lives here, not on `main` (ADR-0084).
  Check this branch out before anything else; `main` has none of it.
- **Removed:** with the other planning files when the last subfeature is Implemented.

> A working note for the sessions that write the UX, the TRDs and the handoff. It restates no
> decision: every rule it relies on is a Q id in a `decisions.md` or a D id in `hld.md`.

## Where it stands (2026-12-14)
- **Programme:** [spec.md](spec.md) (success measures M1–M10, rollout), [decisions.md](decisions.md)
  (Q1–Q46), [hld.md](hld.md) (D1–D14, accepted after two fresh-context reviews, Q24),
  [spike.md](spike.md) (costs).
- **Seven subfeature specs, all Draft**, each with `spec.md`, `decisions.md`, a signed-off `ux.md` and
  a `trd.md` written and reviewed in Stage 2 (one fresh-context review each, its findings fixed, one
  commit per part). **The owner accepted all seven, with ADR-0088 and ADR-0089, on 2026-12-14**; the
  handoffs are in [`handoff/`](../../../handoff/ai-listing.md) and the build has begun (Stage 3). Build order (Q1, Q44):
  1. [listing-drafts](listing-drafts/), shipped in two releases (listing-drafts Q13)
  2. [ai-listing-assist](ai-listing-assist/)
  3. [bulk-photo-drop](bulk-photo-drop/)
  4. [listing-chat](listing-chat/)
  5. [sale-preview](sale-preview/)
  6. [voice-input](voice-input/)
  7. [video-input](video-input/)
- **Prototype signed off by the owner** (Q43): 25 phone screens,
  https://claude.ai/artifact/MchpGHY4VWuEYWYRLv4ABN. The same source is in [prototype/](prototype/)
  (one `.dc.html` per screen, `canvas.json` naming each), so it is readable without the artifact.
  It fixes the shape; each part's `ux.md` fixes every state and the exact words.
- **ADRs accepted 2026-12-14:** ADR-0088 (a product is a draft until it is put on sale) and ADR-0089
  (AI text goes through one port, with its exception for a seller's own spoken words).
- **Open questions:** none for design. The first checks decided ai-listing-assist Q19, bulk-photo-drop
  Q5, voice-input Q5 and video-input Q6.
- **Accepted with the TRDs (2026-12-14):** the words changed after sign-off in bulk-photo-drop's and
  listing-chat's `ux.md`, bulk-photo-drop Q18 and sale-preview Q17. The release items below remain.

- **Build finished (2026-12-23):** all 45 units of the seven parts are built and merged on this branch (b8ae77a8); the build ran as three parallel lanes with `ai-listing-build` and nothing is pushed. The owner's phone walk is [acceptance-report.md](acceptance-report.md); the specs are not yet closed out.

## The owner's plan (2026-12-13)
1. **One session writes the UX for all seven parts** (Stage 1). Each part's `ux.md` gets a
   fresh-context review agent. The owner skims all seven and signs them off together.
2. **Then one session writes the TRDs for all seven** (Stage 2), each reviewed by a fresh-context
   agent; the owner skims and accepts them together. That session ends by writing the handoff.
3. **Then the build runs unit after unit without stopping** (Stage 3, ADR-0085), stopping only on
   the conditions in Stage 3.

The owner's skim is the formal sign-off: record it as `Signed off by owner, YYYY-MM-DD` in each
`ux.md` and as Status Accepted in each `trd.md`.

## Stage 1 — UX (one session, all seven parts, in build order)
For each part, follow `/bb-sdlc ux-start <part>` with these specifics:
- **Prototype:** link the signed-off programme prototype and name the screens of [prototype/](prototype/)
  this part uses. Draw a further screen only where a state matrix needs one that the prototype lacks;
  add it to the same artifact, not a new one.
- **State matrix:** every screen the part adds or changes, all thirteen rows, none blank, including
  the partial and failure cases of programme Q45, and the chat versions of save problems
  (listing-chat R18).
- **Copy deck:** exact words, in the programme's vocabulary (programme Q34): "draft", "Put on sale",
  "suggestion", "Bhendi-Bazaar.Com" — never "Go live", never "BBC". Interface in English (Q27).
- **Decisions:** log every new question in that part's `decisions.md`; decide the reversible ones.
  Gather the owner's into batches of at most five, each with a recommendation, asked once at the end.
- **Review:** after each `ux.md`, a fresh-context agent checks it against the part's spec, decisions,
  `hld.md` and the prototype screens. Fix what it finds, then commit that part alone.
- **End:** one message to the owner with a short summary per part, the open owner questions, and the
  request to sign off all seven.

## Stage 2 — TRDs (one session, all seven, after the UX is signed off) — done and accepted 2026-12-14
For each part, fill `trd.md` from its template:
- Cite the `hld.md` D ids it builds on and its `ux.md`; no code, references to existing code only.
- A Delivery list of units, each tied to its R and A ids, at most about six a release
  (listing-drafts is two releases, Q13). Name the files each unit touches; the handoff copies them.
- A test for every A id, the [CONTRACT] and [MIGRATION] changes, the feature-registry and rate-limit
  entries (hld.md D13), and the settings each part declares (programme Q46).
- **ADRs:** draft the two in hld.md § "ADRs this needs" with `/bb-sdlc adr-new`, Status Proposed, with
  listing-drafts' and ai-listing-assist's TRDs.
- **First checks:** the tunnel request limit (ai-listing-assist Q19); whether the existing Gemini key
  serves text; Google's current text, audio and video prices (voice-input Q5, video-input Q6).
- **Review:** a fresh-context architecture agent per TRD, checking it against the code, the ADRs and
  `hld.md`, as the two HLD reviews did. Fix, then commit that part alone.
- **End:** ask the owner to accept all seven. Once accepted, write `handoff/<part>.md` for each
  (prompt `/bb-build <part> unit <n>`, `after U<k>` or `independent`, files per unit), chained across
  parts in build order, and start the first unit in a new session (ADR-0085).

## Stage 3 — build (unit after unit) — started 2026-12-14, two chains ([handoff/ai-listing.md](../../../handoff/ai-listing.md))
Each unit: failing test per A id first, build, `npm run gate`, `/bb-review` in a fresh context,
commit, push the branch, start the next unit. It stops only when the same check fails twice (CLAUDE.md),
a decision is missing from the docs, or a review finds something blocking, and says why. Each part
is tested internally on its branch and released by the owner (Q22); merging to `main` is the owner's.

## Owner, before the AI parts are released
- Confirm Google's paid-tier terms do not train on sellers' photos, notes, voice or video — the
  pricing page read on 2026-12-13 says "used to improve: Yes" for the Standard tier, so this needs the
  paid terms or a setting that turns it off — and approve the privacy notice's new words
  (ai-listing-assist R15, voice-input R12, video-input R10).
- The evaluation set of 20 products for ai-listing-assist A1 and A2, and a check that the existing
  Gemini key serves text, audio and video before the first AI unit's live call.
- Someone who reads Hindi, Gujarati, Urdu and Hinglish checks the chat's sentences (listing-chat Q15).
- The platform configuration questions stay open; the AI parts use the settings module of Q46 meanwhile.

## Working notes for these sessions
- `npm run docs:check` needs the full git history: run `git fetch --unshallow origin main` once in a
  shallow clone, or the staleness test fails.
- Commit subjects stay under 120 characters (the commit hook enforces it, ADR-0078).
- The Write hook prints a vitest ESM warning on every docs write; the index failure it shows clears
  with `npm run docs:index`.
