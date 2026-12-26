# Handoff — gap fixes, lane D (progress primitive, video line, offline Cancel, ALREADY_USED)

- **Written:** 2026-12-26, branch `gaps-d` (from `ccr-4b1a676a-hyk21k` at 3426170c). Local build mode: committed, never pushed. No migration, no new package, no contract shape change (one rule change: a used read's `gallery`).
- Phone width was NOT viewed (no sign-in in the sandbox).

## Done
- **Progress primitive:** `ui/progress.tsx` (`label`, `value`/`max` or none for unknown, `tone`, `size`; role, aria-valuenow/min/max; pulse stops under reduced motion). The four hand-made bars (AssistPanel, VoiceBox, VideoLineView, selection-bar) use it; `ui-primitives.test.ts` now fails on any other `role="progressbar"`.
- **Video line thumbnail:** `video-thumbnail.ts` draws one frame of the picked file on the phone (hidden `<video>`, canvas, object link revoked, 8 s give-up); `useVideoAdd.thumbnail` -> `VideoLineView`; the icon stays where it cannot; the upload never waits. Copy in `video-copy.ts`.
- **Offline Cancel:** the video store keeps an "owed cancel" row (own key, same `videoUploads` store, no version bump); `useVideoUpload` sends owed cancels on open and on `online`, settles on success or 403/404, keeps on other errors; another person's rows are swept. The file is dropped at once. Decision: video-input Q17.
- **ALREADY_USED:** `useUseVideo` re-reads the read on `ALREADY_USED` and hands its gallery+version to the surface's adoption (form `adoptGallery`, chat `photos.adoptGallery`; not on sale). Server: a used read's `latest`/`GET` now also carries `gallery` (while its frames stay hidden), so the re-read has something to adopt.

## Not done
- Nothing skipped. Not checked on a real phone: the frame drawing (codec-dependent; iOS may need a tap before a `<video>` decodes, in which case it falls back to the icon), 390px look of the line.

## Verify
`npx vitest run tests/unit/progress-primitive.test.tsx tests/unit/ui-primitives.test.ts tests/unit/video-thumbnail.test.tsx tests/unit/video-link.test.tsx tests/unit/video-found-form.test.tsx tests/unit/page-grammar.test.tsx`; `tests/integration/video-use.test.ts` on your database.
Phone: pick a video, Use it: a small picture beside "Uploading"; go to airplane mode mid-upload, Cancel, come back online: the read is cancelled (Drafts shows no waiting video); open the same product on two phones, use the video on one, tap Write it for me on the other: its photos show the other's frames.
