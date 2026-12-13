# CLAUDE.md — social domain

- **Verified:** 2026-12-04
- **Covers:** `server/social/**`

> Read the project-wide rules first: [`/CLAUDE.md`](../../CLAUDE.md). Requirements are in [docs/specs/social-selling/post-composer/](../../docs/specs/social-selling/post-composer/); every decision is in its `decisions.md`, and the architecture in [social-selling's trd.md](../../docs/specs/social-selling/trd.md).

## Purpose
A shop's posts: composed once from its library, its caption and the products it is about, then sent to any of its destinations. It knows no platform (social-selling Q7).

## Boundaries
**Owns:** `Post` and `PostDestination`. **Does not own:** pictures or products (catalog, read through `mediaAssetService` and `productService`), nor any platform: a destination's platform half arrives as a plug (post-composer D2) and its connection lives in `channels`. Other modules' settings for a post (comment-to-DM) are theirs, keyed by the post (Q6).

## Rules
- **A post names only its own shop's ready library assets and its own products**, checked on every save.
- **A save is a compare-and-set on `version`** (D3): a stale save writes nothing and is 409; the composer re-reads.
- **Shape is derived, never stored** (D1, spec R2).
- **A post is retired, never deleted** (ADR-0032): cancelled, kept.
- **Closed sets are the constants in `post.types.ts`**; the migrations pin state and kind with CHECKs.
- **Schedule carries the whole post and moves the version** (D3, Q16); the due job carries that version, so an edit or a cancel leaves the old job a no-op.
- **A destination is published only through its claim** (A-D8): `QUEUED → CLAIMED` in one statement, after the job has taken the post at its version (`PUBLISHING`), which also locks it against edits. A claim older than its 15-minute lease is a dead run's and is taken again; the plug's `attempt` lets it reuse what the dead run made. Each plug takes its own platform lane (A-D9) inside `publish`.
- **A Status is handed over, never posted** (whatsapp-status-kit D1, D4): its plug makes each picture at 9:16 and answers `ready`; the `post-due` event is emitted in the transaction that settles it READY. Only the shop's word moves it on, `READY → PUBLISHED | SKIPPED` in one statement on its own post; "Not posted" is derived from time.
- **Schedule prepares the after-schedule hooks before its transaction and runs their writes inside it** (comment-automations D2): another module's rows for a post exist exactly when the schedule does, the transaction holds one connection, and social imports none of them.
- **Nothing publishes by itself on a connect** (Q13, D5): `connection ready` only offers waiting destinations; the shop releases them (`post-release.service.ts`), each post at the version read. A failed place is released the same way, one more try, while its post's other places keep what they did (Q22).
- **Holds come before any claim** (D6, D8): a stale price or a due job over 6 hours late moves QUEUED destinations to `HELD_PRICE` or `LATE` and the post to Saved, telling the shop once; a held destination counts as untried.
- **A plug answers in our words** (`PublishOutcome.text` is shown to the shop). A plug registers itself on import; the worker entry and the schedule route import each plug module, so social imports no platform.

## Structure
| Path | Holds |
|---|---|
| `post.types.ts` | `POST_STATE`, `POST_DESTINATION_KIND`, `POST_DESTINATION_STATE`, `POST_SHAPE`, `POST_TAB`, limits, DTOs, words |
| `destinations.ts` | The plug contract and registry (D2) |
| `after-schedule.ts` | Hooks other modules register to run in schedule's transaction (comment-automations D2) |
| `post-rules.ts` | Pure rules: shape, caption limits, schedule window, worst destination |
| `post.service.ts` | Drafts (create, get, autosave, duplicate), schedule and cancel |
| `post-publish.job.ts`, `post-publish.service.ts` | `social.publish-due` (D4): late and price holds, claim, publish through the plug, retry, settle; the post sweep (Q17) |
| `status-handoff.plug.ts`, `status-handoff.service.ts` | The WhatsApp Status plug, and the shop's "I've posted it" and Mark as skipped, the handoff page's read (caption, 9:16 files, the shop's Ready queue) and the bell's still-due check (whatsapp-status-kit) |
| `post-release.service.ts` | `connection ready`'s offer, the shop's release of waiting, held and late posts and a failed place's Publish now (Q22), the bell's still-held check (D5, D6, D8) |
| `post-sweep.ts` | The sweep queued after each post's time (Q17) |
| `posts.read.ts` | The Posts page's tabs, counts, weeks and waiting counts (D5, D9); the post detail, its pictures, and the composer's places (unit 4); the post a comment is on, for the inbox (inbox-core Q29) |
| `post-caption.service.ts` | A post's caption from content: write, price changes, Update price (ai-images/social-posts D3, D4) |
| `social.jobs.ts` | Handlers; only the worker imports it |
| `post.repository.ts` | The one writer of `Post` |
| `post-destination.repository.ts` | The one writer of `PostDestination` |
