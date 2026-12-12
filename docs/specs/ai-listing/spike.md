# Spike — AI-assisted listing

- **Date:** 2026-12-12 (`/bb-brainstorm listing drafts and AI-assisted listing`)
- **Feeds:** this programme's specs and TRDs. Removed when the last child is Implemented.

## What already exists
- The product form is photos-first in five steps, with a device draft, a buyer preview and
  readiness hints (`src/components/shared/forms/product/`; product-form Q2, Q10, Q19, Q20).
- Facts already record which level filled them (`server/listing/fill-facts.ts`, `ORIGIN`).
- The generation port, its ledger and the Gemini adapter make **pictures only**
  (`server/content/generation/`, ADR-0076). The port's inputs and its `Generation` row are
  image-shaped (aspect, size, output keys). Nothing generates text today.
- Feature access is a closed set of three (`server/subscriptions/feature-access.types.ts`).

## Options for the AI call
1. Widen the image port to text. Least new code; stretches ADR-0076 and an image-shaped ledger.
2. **A sibling text port in `server/content/`** on the same rules: one adapter per provider on
   plain `fetch`, models as data with dated prices, a ledger row per call in paise. Leaning here.
3. A vendor SDK (Vercel AI SDK). ADR-0076 rejected it for images; the same reasons apply.

Call timing: in the request with a short timeout and a manual fallback, rather than a worker job
and a wait for the result, for a 3–8 second call. The self-hosted request limit (ADR-0087) is unchecked.

Output: Gemini accepts a JSON schema for the reply with image input; the reply is parsed like a
request body, never trusted.

## Cost (third-party trackers citing ai.google.dev, read 2026-12-12; recheck)
About 5,000 tokens in (three photos and a prompt) and 1,000 out per draft:
- Gemini 3.5 Flash-Lite, $0.30 / $2.50 per 1M: about ₹0.35.
- Gemini Flash at standard rates from 2027-01-01, $1.50 / $7.50 per 1M: about ₹1.30.
Tokens per image are uncertain (258 or 1,120 quoted), which moves this by up to 3×.

## What the field does
- Shopify writes a description from a title and at least two features and tells the merchant to
  review it carefully.
- Amazon is reported (secondary sources) to draft listings from images in Seller Central.
- None publishes AI text without the seller seeing it first.

## Failure modes
Provider slow or down → manual form, one sentence. Content refusal → stop, no other model (ADR-0076).
Invented detail → the prompt allows only what is seen or written, and drafted fields are marked.
Runaway spend → per-shop daily limit and a platform monthly limit.

## Not determined
Request time limit on the self-hosted servers; tokens per image on the chosen model; how many
sellers abandon a listing today (no data).
