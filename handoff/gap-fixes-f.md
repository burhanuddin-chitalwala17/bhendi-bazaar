# Handoff — gap fixes, lane F (a staff screen for where a product sells; "Carry on?" and add rights)

- **Written:** 2026-12-26, branch `gaps-f`. Local build mode: committed, never pushed. No migration.
- **State:** done.

## What changed
- **Staff screen.** `/admin/products/[id]` renders `WhereSelling` with `team` for a product on sale (the page already redirects a draft; an archived product reads nothing and shows nothing). The read is `adminWhereSellingDAL.forProduct` (`src/data-access-layer/admin/where-selling.dal.ts`): shop via `productTeamService.shopOf`, then the same places read the shop's page uses; it fails alone. The page imports no org DAL (portal-boundary stays green). The guard is the admin layout (`requirePlatformAdmin`), as for every admin page.
- `WhereSelling` / `AddMarketplace` with `team`: links stay on admin pages (the chat opens the team's chat); no Choose, Open listing or Connect (shop-only screens); the Why box and the admin add route are Lane C's.
- **Carry on.** `ADD_PRODUCT_ROLES` / `canAddProducts` in `src/lib/org-auth.ts` is the one rule; `withOrg(handler, { roles })` refuses any other role (403) and the draft-create route uses it. The org layout passes `canAddProducts` into `ShopPlanProvider`; `CarryOnNotice` renders nothing when false (the kept copy stays on the device). The 403-on-tap path remains as the backstop.
- Checked: the Drafts tab's Continue and Home's "{n} drafts to finish" only open drafts (reads) and each save goes through the draft routes' own guards; listing-drafts Q6 lets any member see them: no client check added.

## Notes
- Both roles (OWNER, STAFF) may add products today, so the server rule refuses nobody yet; it is enforced and tested with a role list, ready for a narrower role.
- Phone-width not viewed (no sign-in in the sandbox).
- Decisions: sale-preview Q19, listing-drafts Q44 (both implemented).
