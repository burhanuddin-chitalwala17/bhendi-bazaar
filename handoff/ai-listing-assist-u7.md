# Handoff — ai-listing-assist U7 (admin row, paused line, privacy notice, evaluation script)

- **Written:** 2026-12-19, lane 2 build session on `ai-listing-lane2`. Local build mode: committed, never pushed. Three `wip:` commits (47b7794a on) precede the unit commit; reviewed in a fresh context, findings fixed.
- **State:** done. This is the LAST assist unit. Decisions: Q45 (new), Q28 `implemented (unit 7)`. Feature Status NOT flipped; build docs NOT deleted.
- **Lane note:** `docs/ARCHITECTURE.md` counts (handlers 209, test files, unit test files), `docs/contracts/content.md`, `scripts/README.md`, `.gitignore`, `package.json` will conflict on merge.

## What shipped
- W6: tab lead is "What this shop can use. …" (the fourth row and its off-confirmation already existed from U2). W7: `GET /api/org/[orgId]/enhancements/usage` (Image enhancement's feature), read by `useEnhancementRun(orgId, open)` on opening; `pausedUntil` shows `enhancementPausedMessage` before a tap, the shop's own pause keeps its words. W8: `STORE_POLICIES_COPY.writingNotice`, in the privacy section.
- `scripts/assist-eval.ts` (`npm run assist:eval`; the trd said `assist-eval.ts` without a folder, put with the other owner-run scripts), fixtures README at `tests/fixtures/assist-eval/README.md` (trd path; the handoff's `fixtures/` shorthand). Without `--yes` it only counts calls and estimates cost; `--runs` is 1 to 5. Rules (flags, plan, report) are tested with a fake model; no test calls a provider. bulk-photo-drop's grouping mode extends this script later.

## Deviations
- New usage route (not in the TRD's list): W7 says "before the tap" and no read existed. Q45.
- Privacy page's "updated" date left unchanged; the no-training sentence is live in code now but must not ship before R15 (below).
- Over-five key features cannot reach the report as a list (the save's limit drops the field); the script flags `keyFeaturesDropped` instead.

## Verify
`npx vitest run tests/unit/assist-admin-notice.test.tsx tests/unit/assist-eval.test.ts`. Mutations (each red, restored): pausedUntil branch, open guard, notice paragraph, tab lead, key-feature and sentence thresholds, claim flag, missing-language skip, dropped-key-features flag, usage reset on reopen.
Phone width: not viewed (no `.env.local`, no auth in this worktree); jsdom tests only. W1-W7 360/768/1280 walk remains the owner's.

## Review (fresh context), fixed
Eval could not spend by accident (now `--yes`, runs capped); dropped key features flagged; Hindi/Urdu sentence ends; unit regex false positives; wood/wooden; failed-call cost note in the report; stale usage after reopen. Left: the live no-training sentence (an owner gate).

## Close-out still to do (not done here)
Run `npm run spec:status -- ai-listing-assist Implemented` after the owner's items; delete build docs per ADR-0081; merge to main is the owner's.
