# instagram-publishing unit 2 — Publish with quota, polling, reuse

- **Status:** done
- **Verified:** 2026-11-30
- **Commit:** `instagram-publishing unit 2: Instagram plugs publish once, quota first [CONTRACT] [MIGRATION]` (see the branch log)

## What it built
The Instagram feed and story destination plugs (post-composer D2), registered on import by `worker/main.ts` and
the schedule route. A due destination: plan and connection checked → the account's `publish` lane taken →
`content_publishing_limit` read (at zero: failed `IG_DAILY_LIMIT`, "Try after 4:00 pm tomorrow", not retried) →
containers made (children, then the carousel parent) → the parent's id kept on `PostDestination.containerId/At` →
status polled every 20 s for 5 min, renewing the lane → `media_publish` once. A retry, or a lost answer, reads the
kept container's status first: `PUBLISHED` is recorded from the account's newest posts (feed by caption, story by
time), never published again; a live container under 24 h is reused; else a new one is made.

## Files
- `server/channels/instagram/publisher.ts` — the flow, with injected deps (pure of DB and network).
- `server/channels/instagram-publish.service.ts` — real deps, `instagramPlugs(deps)`, registration.
- `server/channels/providers/meta/instagram-content.ts` — the Graph calls (containers, status, publish, quota, recent, permalink).
- `server/channels/instagram/fields.ts` — the plug's Zod fields (`aspect`, `userTags`, `collaborators`, `locationId`; all default).
- `server/channels/instagram/publish-copy.ts` — every sentence a destination shows.
- `server/social/destinations.ts` — `DestinationToPublish.container`, `PublishProgress.saveContainer` [CONTRACT].
- `server/social/post-destination.repository.ts` — `recordContainer` (only over this run's claim, by `claimedAt`); migration `20261130210000_post_destination_container`.

## Seams for unit 3
- The composer's fold writes `PostDestination.fields` in `instagramFieldsSchema`'s shape; schedule already checks it.
- `aspect` (SQUARE/PORTRAIT) picks the feed rendition — the crop chips set it.
- AI note (D7) and place search (D5's route) are untouched.

## Surprises and decisions
- Q12: Meta's reference takes story `user_tags` with x/y optional — U1's container stands.
- Q13: refusals are classified from Meta's sentence (never shown or logged); a 190 marks the card Needs reconnecting and the destination Waiting.
- Q17: a retry decides by the kept container's `status_code`, not a caption hash (TRD D2 amended). The container is
  kept only over the claim that made it (`recordContainer` matches `claimedAt`, answers false otherwise), and the lane
  is renewed before every container and the publish; losing either stops the run before it posts.
- Q14–Q16: published-but-not-found is recorded by container id with no link; when the allowance frees; words for failures ux.md lacked.
- Container creation passes `mayHaveTakenEffect: false` (a container posts nothing), so its timeout is a plain retry.

## How to verify
`npx vitest run tests/unit/instagram-publisher.test.ts` (A1–A5, D3, R6) and, against `bhendi_bazaar_ci`,
`tests/integration/instagram-publishing.test.ts` (one post after a lost answer and a retry; quota; lane busy; revoked; a taken-over claim keeps nothing).
On dev with the owner's account: a real carousel with a tag and a collaborator, and a story.
