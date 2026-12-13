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

## Cost (Google's pricing page, aistudio.google.com/docs/pricing, read 2026-12-13 by the review)
- Gemini Flash: $0.75 / $3.75 per 1M tokens in / out until 2026-12-31, then $1.50 / $7.50.
  Flash-Lite: $0.30 / $2.50. Thinking is billed as output.
- A photo costs about 280, 560 or 1,120 tokens at low, medium or high resolution; high is the
  default (ai.google.dev/gemini-api/docs/media-resolution).
- At 2027 Flash prices and about ₹88 to the dollar (second review, 2026-12-13):

  | Unit | Lean (Q32 target) | Likely | Heavy |
  |---|---|---|---|
  | Per call | ₹1.6 | ₹2.9 | ₹4.75 |
  | Per counted product (1.3, 1.5 or 2 calls; up to 3 under Q31) | ₹2.1 | ₹4.35 | ₹9.5 |
  | Per product put on sale (70% of drafts) — M6's basis | ₹3.0 | ₹6.2 | ₹13.6 |

  At about 20 suggested products per active seller a month, listing's ₹5,000 is reached at about
  120 sellers (lean), 57 (likely) or 26 (heavy). The batch tier halves background calls (Q37);
  output and thinking are about three quarters of the likely cost, so the thinking cap matters most.
- Not measured: real thinking tokens, the prompt's size with our categories, the current model id.

## What the field does
- Shopify writes a description from a title and at least two features and tells the merchant to
  review it carefully.
- Amazon is reported (secondary sources) to draft listings from images in Seller Central.
- None publishes AI text without the seller seeing it first.

## Failure modes
Provider slow or down → manual form, one sentence. Content refusal → stop, no other model (ADR-0076).
Invented detail → the prompt allows only what is seen or written, and suggested fields are marked.
Runaway spend → per-shop daily limit and a platform monthly limit.

## Not determined
The request time limit through Cloudflare Tunnel (ai-listing-assist Q19); how many sellers abandon
a listing today (no data until listing-drafts records it).
