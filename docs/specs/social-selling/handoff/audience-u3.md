# audience unit 3: Lists (filter and picked)

- **Status:** done
- **Commit:** `audience unit 3: Lists, filter and picked [CONTRACT] [MIGRATION]` on `meta-whatsapp-connector` (this file ships with it)
- **Decisions:** Q17 and Q21 implemented (except "From file"). Added Q29 (filters composed from other domains' keys,
  not a single SQL query, implemented), Q30 ("From file" comes with unit 4, decided) and Q31 (words, the Lists tab and
  the caps, implemented; renaming and deleting a list parked).

## What changed
- Migration `20261203090000_contact_lists`: `ContactList` (kind FILTER|PICKED, a CHECK ties `filter` to kind,
  `version`) and `ContactListMember` (cascades with its list and its contact).
- `server/audience/contact-list.{types,repository,service}.ts`: `countFilter`, `lists`, `pickedLists`, `createFilter`,
  `createPicked`, `addToList`, `countPicked`, and `listMembersMayReceive` for campaigns. Every count and read is of
  members opted in on WhatsApp right now. Picked members are inserted with `INSERT … SELECT … WHERE orgId` in one
  statement.
- Keys from other domains: checkout `shopBuyersService.keys` (new `shop-buyers.service.ts` over
  `orderRepository.buyerAddressesForOrg`); wishlist `saverKeys`, which calls identity `profileService.reachOf`.
  `contactRepository` gains `countWhere`, `idsWhere` and an exported `audienceWhere`.
- Routes (Social selling, in `feature-registry.ts`): `POST …/audience/lists`, `…/lists/count`, `…/lists/[id]/members`;
  schemas in `audience-list.schema.ts`.
- UI: `CustomersTabs` (Audience · Lists) on both pages. On Audience, `ContactList` gains selection and
  `ListSelectionBar` (Add to list picker, New list from these, Select all <n>). New page `/org/[orgId]/customers/lists`
  with `ListEditor` (name, Bought from, Ordered in the last, Wishlisted, live "<n> opted in") and `ListsTable`.

## Seams the next units build on
- **U4:** add a "From file" condition to `listFilterSchema` and `filterWhere` once `ImportRun` exists (Q30).
- **whatsapp-campaigns U1:** `contactListService.listMembersMayReceive(orgId, listId)` gives contact ids opted in now.
  `ContactList.version` moves when a picked list gains members. Lists with their counts come from `lists(orgId)`.
- **whatsapp-campaigns U3:** add the Campaigns tab to `customers-tabs.tsx`.

## Surprises
- The member insert's `orgId` guard survived its first mutation: the picked count also filters by shop. The test now
  reads the member rows directly.
- `file-cohesion` refused audience reaching three domains. Wishlist now asks identity for the savers' keys itself.
- Review found that emails matched only in the same letter case. They now compare case-insensitively, and the test
  uses a mixed-case contact email.

## How to verify
`npx vitest run tests/integration/audience-lists.test.ts` (5 tests), then `npm run gate`. On a phone: Customers →
tick two rows → New list from these → name → toast "1 opted in of 2". Lists → New list → Wishlisted → count → Save list.
