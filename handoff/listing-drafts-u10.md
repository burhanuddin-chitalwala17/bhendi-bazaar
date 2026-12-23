# Handoff — listing-drafts U10 (done; the form on a draft)

- **Written:** 2026-12-19, by the U10 build session
- **Branch:** `ai-listing-build` (chain A, local build mode: committed, never pushed)
- **TRD:** D15, D17; ux.md S2–S5. Decision Q39 logs the choices. U11 is **not** started.

## What U10 did
- **Form on a draft** (`src/components/shared/forms/product/`): `useDraftAutosave` (changed fields only, one request in flight,
  3 s quiet / blur / step change, refused field waits alone, adopts each version), `usePutOnSale` (S3/S4, offline wait, Q16),
  `useWaitingPhotos` + `PhotoTiles` (offline photos), `useActiveSeconds` (30 s rule), `useDraftForm` (the composition),
  `useRemoveDraft` + `RemoveDraftSheet` (S5, not yet mounted: U11 puts it on the list and the draft's page), `SaveLine`,
  `AlmostThereSheet`, `draft-payload.ts` (pure), `draft-copy.ts`. `lib/offline/draft-store.ts` is the IndexedDB queue.
- **Repair:** "Add product" no longer calls the retired POST (405). `useProducts.createProduct` and the team's
  `POST /api/admin/orgs/[id]/products` are gone; `ProductsApiClient` has `createDraft/saveDraft/putOnSale/removeDraft`.
- **Pages:** org and admin edit pages read `adminProductsDAL.getEditableById` (a draft opens in the five steps, at its `draftStep`).
  `ProductDetails` gained `isDraft`, `draftStep`; the mapping is `data-access-layer/admin/product-details.ts`.
- **Server touch:** a draft's conflict and SKU refusal use ux.md's words (`product-edit.ts`, `product.repository.ts`); `ApiError.data`.

## Seams for U11
- `useRemoveDraft(api, onRemoved)` + `RemoveDraftSheet` are ready; the list/page mount them. `DRAFT_STEPS` and `ROUTES` unchanged;
  the Drafts shelf link is `${base}?shelf=drafts` (a `ROUTES` helper is worth adding with the tab).
- Home's "Product added · n of 5 done" toast: `onSold` in the add container sends Home's setup list back to `returnTo`
  (`?done=product`); the setup list still counts a draft until U11 changes the server read (R18).
- Carry on (S8) needs `writeFormDraft`/`editDraftKey` in `useFormPersist.ts` and the form's create-key `product-creation-form-draft`
  (no longer written: a new product is a draft now).

## Surprises
- Stock: only an `input` on `stockLocations.N.quantity` records stock; the form's untouched 0 is never a row.
- A create that times out is retried on reconnect (may double-create; review item 3, not fixed: needs an idempotency key, parked).
- `useEditRebase` takes a listener ref; a draft re-read after 10 min away puts unsaved changes back.

## Verify
- `npx tsc --noEmit -p .`; unit suite green (3959). Integration: product-drafts-*, db-ops-budget, read-cache-tables pass; the
  parcel/refund/courier/jobs-enqueue failures are the known `Notice` drift.
- Phone width: not run in a browser (no `.env.local` / auth in this worktree); behaviour is covered by the jsdom suites.
