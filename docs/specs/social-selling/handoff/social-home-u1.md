# social-home unit 1 — the Home card

- **Status:** done
- **Commit:** `social-home unit 1: Home social selling card [CONTRACT]` on `meta-whatsapp-connector` (this file ships with it)
- **Built in:** local lane 5. Unit 2 (admin overview) was already built.
- **Decisions:** Q1 → implemented (unit 1); Q6–Q8 added and implemented; Q9 parked.

## What changed
- `src/data-access-layer/org/social-home.dal.ts`: `socialHomeDAL.figures(orgId, now)` asks each owner at once. A figure that throws or takes over 800 ms (`FIGURE_MS`) is `null`.
  - inbox `counts`, automations `answeredThisWeek`, social `postsRead.week` and `waiting`, campaigns `spendThisMonth`, and channels' cards through `channelsDAL.overview`.
- `src/components/social/social-home-view.ts`: `socialHomeView` is pure. It returns `hidden`, `first-use` or `running` with lines in D2 order: a problem (NEEDS_RECONNECT), then Needs you (one line per platform), then the next step with "<done> of <m>", then the figures. Zero and `null` figures are left out.
- `src/components/social/home-card.tsx`: `SocialHomeCard` and its skeleton. Locked shops get `LockedAction` on Connect. Copy is in `SOCIAL_HOME_COPY` (`social-copy.ts`).
- `src/app/(org)/org/[orgId]/page.tsx`: the card sits after the main grid, half width from `lg:`, and streams under its own `Suspense`.
- New reads:
  - `postsRead.week`, through `postRepository.countPublishedSince` and `nextScheduledAt`. Returns `PostWeekDTO`, a contract added in `docs/contracts/social.md`.
  - `autoReplyService.answeredThisWeek`, which shares `weekCounts` with the Auto-replies tab.
- `channelsDAL.overview(orgId, now)` now gathers WhatsApp's checklist facts for both the Channels page and Home.
- `file-cohesion` RECORDED: the DAL and the view, each with its reason.

## Seams for the next units
- **Q9 (parked):** channels still reads Instagram's First post and Comment-to-DM, and WhatsApp's Catalogue and Templates, as not done. So a connected shop always has a step open, and Home never shows "All good". Ticking those steps in `channelsDAL.overview` / `whatsapp-card.ts` / `instagramCard` fixes Home and Channels together.
- No spend screen exists yet. The spend line opens Shop details (Q6). Repoint it there when whatsapp-sending ships one.

## Surprises
- `npx vitest run tests/integration/<file>` works directly. There is no separate integration config.

## How to verify
- Unit tests: `npx vitest run tests/unit/social-home-card.test.tsx tests/unit/social-home-dal.test.ts`.
- Integration test: `npx vitest run tests/integration/social-home-figures.test.ts`.
- Then run `npm run gate`.
- On the preview: Home → the Social selling card below sales. Check it at 360px.
  - Without the plan it shows the lock.
  - With nothing connected it shows Connect.
  - With WhatsApp connected it shows "Next: … on WhatsApp".
