# audience unit 1 — Contacts page, figures, masked numbers

- **Status:** done
- **Commit:** `audience unit 1: Customers page, masked numbers [CONTRACT]` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q19 implemented; Q22, Q24 added and implemented; Q23 added (decided: what later units bring).

## What changed
- `server/audience/audience-view.service.ts` (`audienceView`) and `audience-view.types.ts`: figures, chip/search/paged
  rows carrying only `phoneLast4`, a contact with its last 10 history entries (or all), `revealNumber` (number read and
  `CONTACT_NUMBER_VIEWED` audit entry in one transaction), and `phoneContacts` (pure rule `phoneContactsLine`, Q22).
- `contact.repository.ts`: `audiencePage`, `audienceRow`, `countOptedIn`, `countFor`, `countFromPhone`, `phoneOf`.
- channels: `channelConnectionService.whatsAppContactSync(orgId)` → `WhatsAppContactSyncDTO`, read through
  `connectionPassesRepository.contactSyncOf`. Contract in `docs/contracts/channels.md` and `audience.md`.
- Route `POST /api/org/[orgId]/audience/contacts/[id]/number` (Social selling; in `feature-registry.ts`).
- Pages `/org/[orgId]/customers` (+ `loading.tsx`) and `/org/[orgId]/customers/contacts/[contactId]`; nav item
  **Customers** (group Grow, after Posts, icon `team`); `ROUTES.org.customers(orgId, { chip, q, page, size })`,
  `ROUTES.org.customerContact`.
- `src/components/audience/`: copy, `ContactList` (ResourceList + URL paging), `ConsentBadges`, `ConsentMeaning`,
  `ShowNumber` + `useShowNumber` + `audienceApiClient`. `src/data-access-layer/org/audience.dal.ts`.

## Seams the next units build on
- **U2:** add the `Buyers` chip to `AUDIENCE_CHIP` (Q23) reading checkout's buyers; the Grow card's checkout and
  store-button lines can sit under the figures in `customers/page.tsx`.
- **U3:** Lists — add `PageTabs` (Audience · Lists) at the top of `customers/page.tsx`; `ResourceList` already
  accepts `selection` for `SelectionBar`; chip filters are `audienceWhere` in `contact.repository.ts`.
- **U4:** the Grow card and first-offer sheet; first use currently shows the empty state without an action (Q23).
- **whatsapp-campaigns U3:** the Campaigns tab goes beside Audience on the same page.

## Surprises
- The first mutation of the Stopped chip (dropping "opted in on none") survived; a contact stopped on WhatsApp and
  opted in on email was added to the test, which now catches it.
- Review asked for consent-core's per-status meaning lines on the contact page; added as `ConsentMeaning`.

## How to verify
`npx vitest run tests/integration/audience-contacts.test.ts tests/unit/audience-phone-contacts.test.ts` (9 + 4),
then `npm run gate`. On a phone: menu → Customers → chips, search "4321", a row → Show → full number.
