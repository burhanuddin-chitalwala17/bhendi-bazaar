# inbox-core unit 5 — UI and the tab bar slot

- **Status:** done
- **Verified:** 2026-12-01
- **Commit:** `inbox-core unit 5: the Inbox screens and its tab-bar slot [CONTRACT]` on `meta-whatsapp-connector`

## What landed
- **Pages** `src/app/(org)/org/[orgId]/inbox/`: the list (`page.tsx`, a tab per platform, filters with counts, the
  lock without Social selling, the nothing-connected state), the thread (`[conversationId]/page.tsx`) and
  settings (`settings/page.tsx`, Privacy only). The chosen tab and filter always end up in the address
  (a redirect), so the feed's `router.refresh()` can't switch them.
- **Components** `src/components/inbox/`: `inbox-list`, `conversation-row`, `thread-view`, `message-bubble`,
  `voice-note`, `reply-box`, `privacy-line`/`privacy-log`, `share-sheet`, `details-sheet`; the words are in `inbox-copy.ts`.
  Hooks: `useChangeFeed` (a 5 s poll while visible), `useConversationList`, `useInboxSearch`, `useThread`,
  `useReplyBox` (`useServerForm` with `replySchema`), `useHoldCountdown`, `usePrivacyLog`, `useSupportShare`.
- **Nav**: an `inbox` entry with `tabIf: { feature: "socialSelling", replaces: "earnings" }`; `portalTabs(features)`
  and `activeTabKey(…, features)`. The layout passes `features` and `counts.inbox` (`inboxRead.counts().menu`).
- **Server reads** (decisions Q27, `[CONTRACT]` in `docs/contracts/inbox.md`):
  - `ThreadDTO.conversation.reply` (`REPLY_BOX`) replaces `window`.
  - `MessageDTO.sendAfter`.
  - `inboxRead.tabs` and `inboxRead.media`.
  - `GET …/inbox/messages/[id]/media` (rules in `inbox-media.ts`).
  - Channels' `socialOwners.platformsOf`, `SocialOwner.connected`, `conversationSources.fetchMedia`.
  - Catalog's `adminOrgService.memberFirstNames`.
  - The DAL is `src/data-access-layer/org/inbox.dal.ts`.

## Seams the next units build on
- **inbox-whatsapp U2**: add **Choose a template** and its cost to `reply-box.tsx` for `REPLY_BOX.TEMPLATE_ONLY`
  (the line above the box is already there). Its ⋯ actions go next to `ShareSheet` in `thread-view.tsx`.
- **inbox-instagram U2**: hide/private reply in the same ⋯ slot. Register its source, and the reply box and
  voice notes come alive.
- **enquiry-autoreplies U3**: add the Auto-replies tab to `inbox/settings/page.tsx` (`PageTabs` with one tab today).
- **product-answers U3**: the thread's strip goes above `ReplyBox` in `thread-view.tsx`.

## Deferred (Q26)
- The template picker.
- Platform actions.
- A library picture in a reply.
- Inline photos.
- Products and orders in the details panel.
- Side-by-side panes from `lg:`.
- The @handle in the first-use line.

## Surprises
- Postgres in the container stopped in the middle of the full integration suite, and 71 unrelated tests failed.
  After `service postgresql start` they passed. If many unrelated tests fail at once, check `pg_isready` first.
- The full integration run (2 workers) fails 58 tests in five marketplace suites (channel-import, family-merge,
  marketplace-facts, marketplace-publish, stock-sync). Run on their own with `--no-file-parallelism`, all 101 pass.
  The suites clash with each other when run in parallel; this unit touches none of their code.
- The date rolled over mid-unit, so the `Verified:` dates in the living docs had to be bumped.

## Verify
- `npx vitest run tests/unit/inbox-screens.test.tsx tests/unit/inbox-media.test.ts tests/unit/portal-nav.test.ts`
- Integration: `tests/integration/inbox-screens.test.ts` (A2, A3, A4 and the tabs).
- On a phone with Social selling on, the tab bar shows Inbox in Earnings' place.
