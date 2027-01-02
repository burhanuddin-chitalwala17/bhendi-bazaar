# UX — auto-listing (chat first, then the form)

- **Status:** Draft, for the owner's skim (2026-12-28). Changes listing-chat's signed-off flow (Q12, C2, C7).
- **Verified:** 2026-12-28

## The idea
Show the seller what to do; do not ask what they want. Two photos in, a listing out, three numbers typed, one tap.

## Chat journey (phone and desktop)
1. **Photos.** The seller adds two or more photos. Nothing else is asked first.
2. **We read them.** On the second photo landing, the chat writes name, description and category on its own
   ("Reading your photos…"). No "Write it for me", no photo-sheet choice.
3. **We stage them.** Once the category is known, two scenes are made on the cover photo, picked by product type
   (a rule table, not a question). "Making two pictures of it in a setting…".
4. **The seller sees it.** A card shows the two scenes; "Use both" is the main button, each can be skipped.
5. **Numbers.** Price, quantity, weight (the existing numbers card). Nothing else.
6. **Put on sale.** One button. Bhendi-Bazaar.Com only: marketplaces and "more details" appear only after the product is on sale.

## Rules
- Auto-enhancement is on by default; it uses the shop's existing image-enhancement allowance and the platform spend caps.
  If the plan or allowance refuses, step 3 is skipped silently and the seller still lists with their own photos.
- Bhendi-Bazaar.Com asks no measures (length, width, height…). A marketplace asks them only when the seller connects it.
- A failed reading says so once and leaves the minimum card ("Fill it myself").

## Desktop (from `lg:`)
Chat on the left, live preview on the right; the scene card sits in the chat and its choices show in the preview at once.

## Form (second release)
Three sections instead of five: **Media** (photos, scenes), **Basic** (name, description, category, price, quantity, weight,
Put on sale), **Advanced** (everything else). The same auto-read runs when the second photo lands.
