# Handoff — ai-listing-assist U6 (the form: W1-W5, hooks, copy)

- **Written:** 2026-12-19, by the lane 2 build session on `ai-listing-lane2`. Local build mode: committed, never pushed. Five `wip:` commits (9e43fa81 on) precede the unit commit; they were made as the work went, then reviewed in a fresh context.
- **State:** done, reviewed, findings fixed. U7 not started. Decisions: Q44 (new, implemented unit 6); Q7, Q8, Q9, Q17, Q20-Q25, Q30, Q31, Q34, Q36 now `implemented (unit 6)`. Closes A3-A6, A8, A10, A11, A12 (photo refused), A13 on screen.
- **Lane note:** expect conflicts in `docs/ARCHITECTURE.md` counts, Verified dates and `docs/contracts/catalog.md` (one sentence on `ProductDetails.suggestionMarks`).

## Files (all under `src/components/shared/forms/product/` unless named)
- Copy: `assist-copy.ts` (ux.md's deck, verbatim). Pure rules: `assist-fields.ts` (`planApply`: adopt / local / offer / held), `assist-panel.ts` (`failureOf` maps the refusal code under `details[0].message`; `photoGate`; constants).
- Hooks, one job each: `useSuggest` (the ask, its `askId` kept only when nothing answered, the 15 s wait, slow line, abort on unmount, a tap during an upload waits), `useAssistUsage` (count line), `useListingQuestions` (W4), `useSuggestionMarks` (a mark holds only while the field still equals what it was given; touches since the ask), `useAssistFlow` (the composition: apply, offers, marks, toasts, re-read adoption).
- Components: `AssistPanel` (W1, W2), `SuggestionOffer` (+ `WrittenMark`), `AssistFields` (offer/aside/clamp helpers), `BuyersWillAsk` (W4), `WrittenForYouList` + `AssistReview` (W5), `FormNotices` (split out of `index.tsx` for the size gate).
- Wired in `ProductSections` (panel above the What it is fields, marks beside labels, offers under fields), `ProductStepsForm` and `ProductEditOverview` (Review lists; the edit overview gets the panel in its What it is section), `CategoryPicker` (`labelAside`, `hint`, `openRequest`), `KeyFeaturesField`, `index.tsx` (marks sent with a product on sale's save), `useDraftForm`/`useDraftAutosave` (`marksFor`, `adopt`).
- Outside the TRD's list, each small: `FormField` `labelAside`; `ProductMediaManager` `onUploading` (A13); `ProductDetails.suggestionMarks` (types, `product-details.ts`, `PRODUCT_DETAILS_SELECT` selects the column; draft only). `assistApiClient.suggest` takes a `timeoutMs` so the 15 s counts from the tap. `ProductBasicFields.tsx` (the retired read-only form) was left alone.

## Seams for U7 / later parts
- listing-chat reuses `planApply`, `failureOf` and `ASSIST_COPY`; bulk needs none of it.
- `ProductDraftDTO.suggestionMarks` was never a DTO: the marks ride on `ProductDetails` (draft only). The TRD's `ProductDraftDTO` wording in `docs/contracts/catalog.md` is updated.

## Deviations
- "Use this" on Category goes through today's category-change sheet; the mark is set when the form actually takes the value (`useSuggestionMarks.expect`).
- On a timeout the page `router.refresh()`es; the re-read draft's marked fields are adopted into empty, untouched fields (D8).
- The edit overview shows the panel in its "What it is" section, so W1 is reachable on a product on sale.

## Verify
`npx vitest run tests/unit/assist-form.test.tsx tests/unit/assist-form-logic.test.ts` (about 58 tests). Phone width: not viewed in a browser (no `.env.local` or auth in this worktree); jsdom tests only.

## Review (fresh context) and what it changed
Fixed: marks now clear after a Save on a product on sale (a second Save sent them again and would double-count R12); the "Written from {n} of your photos." line counts failed photos; tests added for the 15 s remaining-deadline and for leaving mid-ask.
Left (nits): a failed upload inside the gallery itself reads as "no photo" (only the offline queue's failed tiles are counted); `focusAssistField` finds nothing under a collapsed "More options"; the progress bar is a hand-rolled div (no primitive exists).
Mutation lines: planApply touched/on-sale/held guards, marks-only-if-unchanged, photoGate, limit mapping, askId reuse, marksFor, toast-on-other-step, questions cap, marks clear after Save: each turned the tests red and was restored.
