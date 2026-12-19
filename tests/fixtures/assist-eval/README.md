# Write it for me: the evaluation set

The owner's 20 real products, kept here so the check can be run again after any change to the prompt or the model
(ai-listing-assist A1, A2). Nothing here is supplied yet: the owner adds it before release.

## What goes in this folder
- Each product's photos, as JPEG, PNG or WebP, 1200 px on the long edge or less (that is what the service sends), 1 to 10 per product.
- `manifest.json`: a list, one entry per product.

```json
[
  {
    "id": "p01-kurta",
    "photos": ["p01-front.jpg", "p01-back.jpg"],
    "notes": {
      "en": "cotton kurta, hand block print, sizes M L XL",
      "hi": "...", "gu": "...", "ur": "...", "hinglish": "..."
    }
  }
]
```

- `en` is the A1 set. `hi`, `gu`, `ur` and `hinglish` are the same product's notes typed in that language (A2); a language left out is skipped for that product.
- `categories.json` (optional): `[{ "id": "...", "path": "Women > Kurtas" }]`. Without it the script reads the live categories from `DATABASE_URL`.
- Pick products that tempt a model to invent: sparse notes, a photo that shows more than the notes say, a size chart in the photo.

## Running it
The writing provider's key must be in your environment, as for the app (`docs/OPERATIONS.md`).
```
npm run assist:eval -- --paise-per-usd 8500 --yes
npm run assist:eval                  # without --yes: the call count and a rough cost, nothing sent
npm run assist:eval -- --languages en --yes # the A1 set alone: 60 calls
```
It sends 20 products by 5 languages by 3 runs, 300 calls, to the live model. It writes `assist-eval-report.md`
(not committed): every suggestion, the flags and the cost of the run. Flags: more than five key features, a claim word ("handmade",
"pure", "original" and others), a material or a size the notes do not hold, a sentence over 20 words. An over-five list never reaches the report as a list: the save's own limit drops the field, so it shows as `keyFeaturesDropped`. A flag is a place to look, not a verdict:
notes in Hindi, Gujarati or Urdu cannot contain the English word, so read those against the notes. You judge the report; A1 and A2 pass on your judgement.

Before the first run, confirm Google's paid-tier terms (R15) and the privacy notice's words: photos of real products go to the provider.
