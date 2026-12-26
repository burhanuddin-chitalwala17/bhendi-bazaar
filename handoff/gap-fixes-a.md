# Handoff — gap fixes, lane A (listing-drafts, ai-listing-assist, bulk-photo-drop)

- **Written:** 2026-12-26. Branch `gaps-a` (from `ccr-4b1a676a-hyk21k` at 0ca11ee3). Local build mode: committed, never pushed. No spec closed out.
- Source: `docs/specs/ai-listing/acceptance-report.md` 8c and the unit handoffs.

## Fixed
- **Drafts row photo:** the row already rendered `thumbnail` (photo, or the logo when none); now pinned by a test.
- **Draft page 404:** unknown id or another shop's id calls `notFound()`; `[id]/not-found.tsx` says "This product no longer exists." The admin twin already used `notFound()`.
- **Carry on:** per-shop key (`creationDraftKey`), a copy under the old key moves to the first shop that opens it, a 403 on Carry on hides the notice, "Add photos" opens the new draft on Photos.
- **Drafts list:** re-reads on focus (`useRefreshOnFocus`, 30 s gap); column labels in `DRAFTS_LIST_COPY`; `agoWords` takes `now` from `useClock` (null until mounted).
- **Double create:** the device sends a `clientId` (UUID) with the create and each retry; the server makes the draft with that id as its primary key and returns it on a repeat. No migration (Q43). `[CONTRACT]`: one optional field.
- **Assist nits:** a gallery upload that failed reads "haven't uploaded"; `focusAssistField` waits for a hidden group.
- **Bulk:** "Try again" on a failed Sort them myself; a specific message for a shop with no code; `SORT_KIND`, `SALE_STATUS`, `FLOW` and `ANSWER` constants instead of literals; B1 names a spend-limit pause from the usage read.

## Not done
- Assist progress bar: `ui/` has no progress primitive; the hand-rolled div stays.
- "Carry on?" add-rights check is learned from the server's 403 on tap, not before showing (the org layout gives the client no role).
- u6.md "copy words not in the signed-off deck": the handoff lists none by name, and ux.md says B7's interim words were retired; nothing found to change.
- Assist U7: nothing open.

## Verify
`npx vitest run tests/unit/drafts-shelf.test.tsx tests/unit/draft-page-not-found.test.tsx tests/unit/draft-form.test.tsx tests/unit/assist-form.test.tsx tests/unit/assist-form-logic.test.ts tests/unit/bulk-photos-screen.test.tsx`; integration `tests/integration/product-drafts-commands.test.ts`. Phone width not viewed (no sign-in in the sandbox).
