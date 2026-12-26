# Handoff — gap fixes, lane C (a reason when the team adds a marketplace)

- **Written:** 2026-12-26, branch `gaps-c`. Local build mode: committed, never pushed. No migration (audit metadata is JSON). `[CONTRACT]`.
- **State:** done. Owner decision 2026-12-26 (sale-preview Q18).

## What changed
- `teamAddSellPlacesSchema` (`{ channels, reason }`, `reason` = `teamReasonField`); `POST /api/admin/products/[id]/sell-places` parses it and records `{ orgId, channel, reason }`. The shop's route and schema are unchanged (a `reason` there is still a 400).
- The admin chat set route's send entry now carries the set's own reason (it was already required there): it was recorded without it.
- The shop's team history reads the send entries (`productTeamService.history`, `toTeamEdits`, `sentTo` on `ProductTeamEditDto`): "Bhendi-Bazaar.Com team added Amazon · reason". The shop's own sends (no reason) and the bulk send's team entries carry or lack a reason as before; only entries with a reason and a channel are shown.
- `AddMarketplace` takes `team`: a required "Why" box (the bulk dialog's `FormField` + `Textarea` pattern, words in `where-selling-copy.ts`), blocks an empty one, calls `adminSellPlacesApiClient.add(productId, channels, reason)`. `WhereSelling` passes `team` down (default false).

## Checked and left
- Admin bulk put-on-sale (`teamPutOnSaleSchema`) already requires a reason. Admin chat set with `sendTo`: covered by `teamChatSetSchema`'s reason.
- Admin suggest / use / retry / video routes write nothing the shop would not do itself: left.

## For the owner
- No page renders `WhereSelling` with `team` yet (the team has no product-page twin of it today); the box is ready where it does.
