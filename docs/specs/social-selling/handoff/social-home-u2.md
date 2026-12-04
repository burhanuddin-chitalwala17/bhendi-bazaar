# social-home unit 2 — admin overview

- **Status:** done
- **Commit:** `social-home unit 2: admin social overview …` on `meta-whatsapp-connector` (this file ships with it)
- **Built in:** local lane 1. Unit 1 (the Home card) was not built yet; this unit does not depend on it.
- **Decisions:** Q2–Q5 added, all `implemented (unit 2)`. Q1 stays decided (unit 1).

## What changed
- `server/analytics/social.{types,repository,service}.ts`: `adminSocialOverview(now)`, one row per platform.
  - Connected = CONNECTED, NEEDS_RECONNECT or SETTING_UP. Needing attention = NEEDS_RECONNECT or SETUP_FAILED.
  - Up to 20 shops needing attention are named per platform, most recently changed first. The count includes all of them.
  - Events failing = DEAD `MetaEvent`s received in the last 24 h, plus `MetaUnroutedCount.unrouted` for today and yesterday (UTC).
  - Sends failing (WhatsApp only) = FAILED or UNCERTAIN `WhatsAppSend` rows changed in the last 24 h.
  - The repository runs five reads at once. It writes nothing and names no sealed column.
- `onboarding` is always `null`: `MetaOnboardingCount` was never built (connect-whatsapp Q21, social-home Q2).
- `src/components/social/admin-social-overview.tsx`: a server component with a card per platform, using copy from `ADMIN_SOCIAL_COPY`.
- `src/app/(admin)/admin/channels/page.tsx`: the Social section, streamed under `Suspense` with row skeletons.
- `src/data-access-layer/admin/social-overview.dal.ts`: if the read fails, the section is left out and the page still renders.
- `server/channels/channel-connection.types.ts` re-exports `SOCIAL_PLATFORM`, its labels and its type. Code outside channels can now name the platforms through the public `.types` file instead of `social/types`.

## Seams for the next units
- **social-home U1 (card):** analytics has no shop-level figure here. U1 reads each owning domain's own figure (TRD D1).
- **connect-whatsapp, when it builds `MetaOnboardingCount`:** fill `onboarding: { used, limit }` in `social.service.ts`. The card already shows "<n> of <m> this week" and turns amber at 90%.
- A shop needing attention links to `ROUTES.admin.org(orgId)`. No admin page shows one shop's connections yet (Q3).

## Surprises
- `ChannelConnection_tokens_check`: a DISCONNECTED or SETUP_FAILED row must have no `accessToken`. Test fixtures must match this.
- Review finding left open: the sends count filters on `state` and `updatedAt`, and no index covers that pair (the only one is `(orgId, state, createdAt)`). Closed: `(state, updatedAt)`, social-home Q10.

## How to verify
`npx vitest run tests/integration/admin-social-overview.test.ts tests/unit/admin-social-overview.test.tsx tests/unit/admin-social-overview-dal.test.ts`, then `npm run gate`. On the preview: Admin → Channels → Social, below the register.
