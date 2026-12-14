# TRD — listing-chat

- **Status:** Accepted — by the owner, 2026-12-14
- **Domain:** listing (the conversation, its reading, question order), catalog (saving through the draft and on-sale saves), content (the writing port)
- **Phase:** 12 — The shop's own store
- **Verified:** 2026-12-14
- **References:** [spec.md](spec.md), [decisions.md](decisions.md), [ux.md](ux.md) (signed off 2026-12-13;
  its "Changes after sign-off" await the owner), [../hld.md](../hld.md) D2, D3, D5, D6, D8, D9, D10,
  D13, D14, [../decisions.md](../decisions.md), [../listing-drafts/trd.md](../listing-drafts/trd.md),
  [../ai-listing-assist/trd.md](../ai-listing-assist/trd.md), [../bulk-photo-drop/trd.md](../bulk-photo-drop/trd.md),
  ADR-0013, ADR-0067, ADR-0088, ADR-0089

> Technical approach and decisions. No code — references to existing code only, to justify a decision.
> New files are named without their top folder (`server/`, `src/`, `tests/`, `scripts/`), as they do
> not exist yet; existing files carry their full path. Builds on listing-drafts (drafts, `patchDraft`,
> the offline store, the measure row), ai-listing-assist (the port, the guard, the suggestion, the
> questions service) and bulk-photo-drop (`QuestionCard`, price sense), and is built after them
> (programme Q1).

## Approach
The chat is a second face on the same product (hld.md D10): every change it makes goes through the
same commands the form uses — listing-drafts' `patchDraft` on a draft, today's compare-and-set save on
a product on sale, catalog's stock command — so the product stays the one truth and the form shows
every answer the moment the seller switches. The conversation is a log owned by listing: what was
asked, which facts a saved set changed, and who said it, never a value the product does not hold.
Questions come from ai-listing-assist's questions service, divided into sections the chat walks in
order; picks are held on the device until Save answers (Q14). The model is called only to read
something the seller typed or said (`CHAT_READ`), and what it reads is shown back and confirmed
before anything is saved (programme Q17, Q18). The chat's own sentences are fixed text in five
languages, chosen by the language of the seller's latest read message (Q15): no call writes a reply.

## Prior art
- **Conversational commerce listing flows** (Meesho's and Shopify's mobile "add product" assistants,
  WhatsApp Business catalogue prompts): one question at a time with quick replies, free text as a
  fallback. Followed (Q1); departed from where they let a model's reading save directly — ours always
  reads back first (programme Q18).
- **Slot filling with confirmation** (dialogue systems, Google's Dialogflow "required parameters"
  with confirmation prompts): a closed set of slots, each filled from free text and confirmed.
  Followed: the slots are the product's facts and fields; the permitted answers are the closed set
  (D6).
- **Chat as an event log over a source of truth** (Intercom, Linear's activity feed): messages
  reference the record and render its current state, rather than copy it. Followed (D1): a saved set
  names fact keys; its values are what the product holds now.
- **Our own form** (product-form Q11, Q35; listing-drafts D11): compare-and-set on `version`, the
  newer copy returned on conflict. Followed exactly; the chat asks which to keep instead of
  re-applying (ux.md C9).

## Technical decisions
- **D1 — The conversation [MIGRATION] (hld.md D10; R15, R16, Q5).** Owned by listing,
  `listing/chat/chat.repository.ts`:
  - `ProductChat`: `id`, `productId` (unique; foreign key to `Product` **on delete cascade** — a chat
    carries no money, and removing a draft removes its chat, Q5), `orgId`, `language` (closed set
    `EN`, `HI`, `GU`, `UR`, `HINGLISH`; the latest read message's, Q15), `createdAt`, `lastMessageAt`.
  - `ChatMessage`: `id`, `chatId`, `createdAt`, `authorKind` (`SELLER`, `TEAM`, `CHAT`), `authorId`
    (null for `CHAT`), `kind` (closed set: `SELLER_TEXT`, `SELLER_VOICE` — added by voice-input —,
    `CHAT_SENTENCE`, `SAVED_SET`, `UNDONE_SET`, `SUGGESTION`, `PUT_ON_SALE`), `text` (only for the
    seller's own words, up to 2,000 characters), `sentence` (a key from the closed set of chat
    sentences, with its parameters limited to fact keys, counts and names — never an answer value),
    `facts` (fact and field keys a saved set changed), `setKind` (`ANSWERS`, `NUMBERS`, `COPY`),
    `setId` (the device's id for a set, unique, D3). Index `(chatId, createdAt desc)`; read 30 at a
    time by cursor (R15).
  - `ChatUndo`: one row per chat holding the **last** saved set's message id, its previous values and
    origins, its previous stock counts, and the version its save returned; replaced by the next set,
    emptied by Undo, deleted with the chat. It is the one place previous values live, so Undo (Q3)
    can write them back; it is never shown.

  **What is never stored.** Read-backs ("Fabric: Cotton?"), conflicts (C9 Refused's "{who} changed
  {field} to {value}") and unusual-price notes carry answer values, so they are rendered on the device
  from the product and the server's reply and are never `ChatMessage` rows. A stored saved set renders
  its fact keys with the product's current values.

  **Creating the chat.** The quiet scope refuses every table but listing-drafts' `QUIET_TABLES` (its
  D9), so `createDraft` does not make the chat. The chat is upserted on `productId` (`ON CONFLICT DO
  NOTHING`) after the draft's command commits, and by the chat's GET on first opening an existing
  product (R11), so two first opens make one chat. The first message of a new product is a fixed
  sentence, not stored until the draft exists. Messages are written after the product command
  commits, in their own statement, and never fail it: a failure is logged, the set result says Undo is
  not available, and the saved set still shows from the product.

  **Who writes which message.** `chat.service` writes every row, through `recordMessage`, which other
  commands call after they commit: ai-listing-assist's `assist.service` after a suggestion that applied
  fields (`SUGGESTION`), listing-drafts' put-on-sale service after Put on sale (`PUT_ON_SALE`). Each
  is a no-op when the product has no chat.

- **D2 — Questions in sections (R3, R9, R11, Q2; hld.md D9) [CONTRACT].** ai-listing-assist's
  `listing-questions.service` gains a `section` on each `ListingQuestion`: `MINIMUM` (listing-drafts'
  `saleMinimum` items, with "What is it?" first when there is no category, programme Q45), `REQUIRED`
  (Bhendi-Bazaar.Com's required facts), `TYPE` (the type's other facts), `MARKETPLACE` (asked only by
  connected marketplaces, each naming who asks). The chat walks `MINIMUM` and `REQUIRED`, then
  `TYPE`, then says C7, then offers `MARKETPLACE` as C8. Price, MRP, stock and weight are `MINIMUM`
  or `REQUIRED` items the chat routes to the numbers card (D7), always after "What is it?", so a
  product has its type before its numbers. A product made without the chat (R11) opens on the same
  list; none left gives C1 Empty.

- **D3 — Picks on the device, sets on the server (Q1, Q3, Q14; R4, R18).** A card's picks are held
  in listing-drafts' IndexedDB database (`lib/offline/draft-store.ts` gains a `chatPicks` store, keyed
  by product and card), so leaving or closing keeps them. Save answers sends one set:
  `POST /api/org/[orgId]/products/[id]/chat/sets` with `setId` (a uuid the device makes once per
  set), `setKind`, the changes (fact keys and their permitted answers, field values, numbers as
  typed), what each answer came from (`askId` for an answer read by D4, `fromProductId` for a copy,
  nothing for a tap), and the seen `version`, parsed by `lib/validation/schemas/chat.schema.ts` (new,
  `.strict()`, every fact checked against the product type's permitted answers server-side; a fact
  the type does not ask is refused). `chat.service.ts` then:
  - **replays** a seen `setId`: the stored result is returned and nothing is written again;
  - **derives each answer's origin on the server** (Invariant 4; `product.schema.ts` keeps origin the
    server's word): `ASSISTANT` only when the cited `askId`'s `CHAT_READ` reply, for this product,
    holds that answer; `COPY` only when the server re-reads that answer on `fromProductId` in the same
    org; otherwise `PRODUCT`. The origins are passed to the command as a server-only argument;
  - on a draft, calls catalog's `patchDraft` with the product's facts merged with the set — one
    compare-and-set write, as bulk-photo-drop D7 settled, since `bb_write_answers` rewrites the whole
    answer set and bumps no version;
  - on a product on sale, calls today's on-sale save (`updateProduct`, compare-and-set) — "Saved —
    buyers see it now";
  - writes `ChatUndo` and the `SAVED_SET` message after commit, and returns the new `version`
    (adopted by the device), the saved fact keys, the message id and whether Undo is available.

  Catalog's `patchDraft` (listing-drafts D11) and `updateProduct`
  (`server/catalog/admin.product.service.ts`) gain an optional server-only `answerOrigins` argument —
  never a field of any request schema — which `takeOwnership` (`server/listing/fill-facts.ts`) uses
  in place of `PRODUCT` for those keys. A later save from the form makes them the product's own again,
  as any edit does, so the measure's assistant and copy counts (D5) are what stood at Put on sale.

  **Undo** (`POST …/chat/undo`, body the `SAVED_SET` message id and seen version) is refused unless
  that id is the one `ChatUndo` holds, so a member cannot undo another member's later set; it writes
  `ChatUndo`'s values back through the same command with the recorded version as the seen version,
  and stock as a compare-and-set against the counts that set saved. A product changed since is refused
  with "This changed since — Undo isn't possible now." (ux.md, "Changes after sign-off"). Undo covers
  the last set whatever saved it (Save answers, All correct, Copy answers; ux.md C4).
  **Switch to form** first sends the picks so far as a set (Q14), then opens the form.
  **Offline** (C9): sets wait in the same store marked "Not sent yet" and go in order on reconnect,
  each rebased on the version the previous own set returned (listing-drafts D17), so a queue of the
  seller's own sets is never refused by itself; a set refused because the product went on sale
  meanwhile asks Send or Discard, and Send resends it through the on-sale save. **Conflicts:** a
  `version` refusal by someone else's change returns `versionConflict`'s answer (who, when, the newer
  copy, listing-drafts D11); the device asks "Which should it be?" with both values and resends the
  choice on the newer version. A lost response is resent with the same `setId` and replayed, never
  shown as the seller's own conflict.

- **D4 — Reading what the seller types (R5, R6, R12, R13; programme Q3, Q17, Q18).** Purpose
  `CHAT_READ` on the writing port, standard tier (a seller waits). It supersedes bulk-photo-drop's
  `ANSWER_READ` for the chat (bulk-photo-drop's TRD says so). Input, as labelled data parts: the
  seller's message; the open card's question with its permitted answers; the product's other open
  questions with theirs (at most 20 questions, at most 40 answers each, the open card first — the
  input is capped at 4,000 tokens by a test on the largest type); and which fields can be changed by
  text (name, description, key features). Reply schema, parsed per field against those closed sets
  (ai-listing-assist D6): `language` (`EN`, `HI`, `GU`, `UR`, `HINGLISH`) and one `intent` —
  `ANSWER` (fact key and one or more permitted answers), `FIELD` (field and text, run through
  ai-listing-assist D5's contact stripper and parsed against `catalog/product-text-limits.ts`),
  `NUMBERS` (any of price, MRP, stock, weight, each with the amount as digits, its unit, and `perSet`
  with a count when the seller said a set — "₹500 for 3"), `OFF_TOPIC`, or `NONE`. An answer outside
  the permitted set, a fact not asked, a number without digits, is dropped and becomes `NONE` (C4
  Refused, "I couldn't match that…"). Spoken Hindi numbers ("dedh sau") are read to digits by the
  model and shown back (A5); nothing is saved until the seller taps Yes. Prompt `CHAT_READ` v1 in
  `writing/prompts.ts`, never edited once a row records it.

  **Reads are never products.** A read does not go through ai-listing-assist's `AssistAsk` (whose
  attempts and counts are for suggestions, its D12). It has its own replay: the device's `askId`
  is the `Writing` row's idempotency key (`chat:{productId}:{askId}`), so a seen `askId` returns the
  stored reply uncharged. Each read is one `Writing` row (subject: the product id), counted in money
  with the per-shop guard (ai-listing-assist D9) and never against the shop's products; a test holds
  that ten reads on one product count zero products. Worst case: about 4,000 tokens in and 512 out,
  about ₹0.6 at 2027 Flash prices.

  Time limits as ai-listing-assist D8 (10-second call; the device shows "Reading your message…" at
  3 s and gives up at 15 s, C1 Slow); a read applies nothing, so a late reply is simply not shown.
  Route: `POST /api/org/[orgId]/products/[id]/chat/read`, `{ feature: AI_LISTING }`, body `askId`,
  `text` ≤ 2,000 characters, the open card's fact key. Before the draft exists, a typed message makes
  the draft first (listing-drafts' create, as the first change), then is read on its id. With
  suggestions paused or the feature off (R13, Q11) the device does not call it and the chat asks for
  a tap; the typed message is kept as a `SELLER_TEXT` message.

- **D5 — The assistant's origin (hld.md D10; Q18).** `ORIGIN` (`server/listing/listing-facts.ts`)
  gains `ASSISTANT` (an answer the model read from the seller's words and the seller confirmed) and
  `COPY` (an answer copied by "Same as…"); the stored-answer schemas there read from `ORIGINS`, so
  both parse. No migration: `bb_write_answers` keeps each answer verbatim, origin included, and maps
  an origin it does not know to `product` in the value row's `source` and the read copy's `src`
  (answers_live_in_values migration), which is right — `VALUE_SOURCE` names the level a value is
  inherited from, and an assistant's or a copied answer is the product's own. So a brand or family
  correction leaves them alone, as it leaves the seller's own (`fact-correction.service.ts` matches
  its level's origin only). A test holds that a product with both origins reads back with every
  answer. listing-drafts' measure counts `answeredByAssistant` and `answeredByCopy` from
  `answer->>'origin'` at Put on sale; before this release, a "Copy from" creation is counted by its
  `madeAs`.

- **D6 — "Same as…" (R7, A6; programme Q20).** C6 reads the shop's products through copy-product's
  picker read (`listCopyOptions`, catalog), the latest in the same category first.
  `GET …/chat/copy-preview?from={id}` returns what would be copied: the source's answers to facts
  this product's type also asks (through listing's value read), which it lacks, and which answers
  the seller gave that would be replaced (C6 Partial, Terminal error, Refused). **Copy answers** is a
  set (D3) with `setKind: COPY` and `fromProductId`, never photos, price, stock or weight. The
  source must be the same org's; a product of another shop is refused as not found.

- **D7 — The numbers card (R6, A5; programme Q18; Q16).** Price, MRP, stock and weight are read by
  D4's `NUMBERS` intent or typed in boxes, and always shown back (C5) before **All correct**, which
  sends a `NUMBERS` set: price and MRP as rupees, converted with `moneyToPaise` on the server
  (Invariants 1, 3); weight in grams; stock as `stockLocations` rows, each with its `orgAddressId`
  and the count the seller saw, as the form sends them (`product.schema.ts`), checked against the
  org's locations (`assertLocationsBelongToOrg`) and written as a compare-and-set (Invariant 6). The
  whole set is one call of `patchDraft` or `updateProduct`, so price, weight and stock save together
  or not at all. **A set (Q16):** "₹500 for 3", confirmed as a set, saves price ₹500 and the pack fact
  `PACK_QUANTITY` ("Pack of", `FACT.PACK_QUANTITY`) as 3; the per-piece figure is computed on the device
  for display only and never sent. "Pack of" is asked by some types only
  (`20261108150000_dynamic_form_questions`): on a type without it, C5 offers "₹500 each" or **Type
  it**, with "This kind of product has no 'Pack of'. Give the price for one, or name the set in its
  name." (ux.md, "Changes after sign-off"). Read two ways, C5 Refused offers both with what each
  saves. **Unusual price** reuses bulk-photo-drop's `listing/bulk/price-sense.ts` (the same
  thresholds, same domain). Nothing in this card is ever suggested.

- **D8 — The chat's words in five languages (R8, A7, Q15).** `components/listing/chat/chat-copy.ts`
  holds every chat sentence as a key with its English, Hindi, Gujarati, Urdu and Hinglish text; the
  stored `sentence` key chooses it at render, in the chat's `language` — or in English while reading
  is paused or the feature is off (ux.md's copy deck, Q15), which the chat's GET reports. Cards,
  chips, buttons and answers come from their English copy modules. A unit test fails on a sentence
  key missing any of the five, and on a sentence over three lines at 360px's measure (C1 Long
  content, by character count). The translations are written with the build and checked by someone
  who reads each language before release (Q15): an owner item, not a design question.

- **D9 — What the chat says about the rest (R2, R9, R12, R14; C3, C7, C8).**
  - **The suggestion** is ai-listing-assist's `suggest` (its D16), called from the photo sheet; its
    result is shown as C3's card, with a `SUGGESTION` message naming the fields filled (D1). The
    card's Change edits inline and sends a `FIELD` set; Category opens today's category picker and
    sheet.
  - **Ready (C7)** comes from `saleMinimum` being met; **Put on sale** is listing-drafts' command, its
    result a `PUT_ON_SALE` message; marks left unchecked come from `suggestionMarks`.
  - **Marketplaces (C8; Q13).** On a draft, saving `MARKETPLACE` answers only saves them. On a product
    on sale, sending to a marketplace is sale-preview's per-channel publish, built two parts later
    (hld.md D2's table; sale-preview Q16): until then C8 on a product on sale saves the answers and
    says so, with the interim words in ux.md's "Changes after sign-off", and its turned-down entry is
    sale-preview's to add. The Channels plan refusal reads `FeatureAccessDTO.channels`, as
    `LockedAction` does today.
  - **Off topic (R12)** is D4's `OFF_TOPIC`, answered with the fixed sentence and **Help**.
  - **Team (R14):** a set or message sent through the admin twins is `authorKind: TEAM` and renders
    "Bhendi-Bazaar.Com team"; another member's renders their name.

- **D10 — Pages and switching (R1, R10, Q8, Q9; C10, C11).** `/org/[orgId]/products/new` becomes the
  chat; listing-drafts' form there moves to `?view=form`. Both make no draft until the first change
  (listing-drafts R1): in the chat, the first photo added, the first typed message or the first saved
  set. Once the draft exists the URL is replaced with `/org/[orgId]/products/[id]/chat` (or `…/edit`
  in the form) without a navigation. `/org/[orgId]/products/[id]/chat` is a new server page reading
  the chat's latest 30 messages and the product through the data-access layer. **Back to chat** opens
  the card holding the first unanswered question, with "Saved in the form: {facts}" when the form
  answered the open one. The products row menu and the product page gain **Chat** (C11), the admin's
  product page **Chat for shop**, an admin page under the existing admin product pages, and the remove
  sheet "Its chat goes too." Every path goes through `ROUTES`.

- **D11 — Switches measured (R17, A14; hld.md D14; M8).** listing-drafts' `ProductMeasure` gains
  `switchesToForm`, `switchesToChat` and `switchQuestions` (a JSON list of the fact key open at each
  switch), written through `productMeasureService` with the switch in one statement — an atomic jsonb
  append capped at 50 entries, never a read then a write — and surviving a removed draft (the measure
  has no foreign key). The saved query gains M8's switch lines.

- **D12 — Routes and load (hld.md D13 as amended).** Under `/api/org/[orgId]/products/[id]/chat/`:
  `GET` (latest messages and the chat's state; `?before=` for earlier, `?after=` for new since, asked
  when the chat regains focus and every 30 s while it is open — another member's sets are rare), `POST
  sets`, `POST undo`, `GET copy-preview`, `POST read`, `POST switch`. Only `read` calls a model and is
  `{ feature: AI_LISTING }`; the rest are `{ core: FREE }`, so the cards and saving work with the
  feature off (R13). The admin twins sit under `/api/admin/products/[id]/chat/…` — `GET`, `sets`,
  `undo`, `copy-preview` — guarded as today's admin product routes; ADR-0063's registry excludes
  `/api/admin`. `read` has no admin twin: the team taps answers (R14). The suggestion uses
  ai-listing-assist's routes. A set is at most 6 statements beyond its product command (the replay
  read, the undo row, the message, `lastMessageAt`, the measure), held by `db-ops-budget.test.ts`.

## Hazards
- **H1 — A misread number is saved.** Answered by D4 and D7: nothing read is saved before the
  seller's Yes; money converted on the server; a set never saved as a per-piece price.
- **H2 — The chat and the form disagree.** Answered by D3: one product, the same commands, the
  version adopted after every set.
- **H3 — A typed message steers the model or leaks a contact.** Answered by D4 (data parts, closed
  sets) and ai-listing-assist D5 (stripper on every reply); the seller's own text is stored only in
  their own chat.
- **H4 — Messages fill the database.** Answered by D1: short rows, the seller's text capped at 2,000
  characters, read 30 at a time, deleted with a removed draft; reads cost money per shop (D4).
- **H5 — The undo record holds values the product no longer has.** Answered by D1 and D3: one set per
  chat, named by its message, never shown, replaced by the next set and gone with the chat.

## Packages
None.

## UI approach
Screens, states and words are ux.md's (C1–C11), with its changes after sign-off. Rules:
[src/components/CLAUDE.md](../../../../src/components/CLAUDE.md).
- **Per form factor (ADR-0050).** Phone first: full-screen chat, sticky header, message box above
  the keyboard; cards full width of the column. C2 is a full-height sheet becoming a centred
  `FormDialog` from `md:`; C6 is `ResponsivePicker` (sheet on a phone, popover from `md:`). `md:` the
  chat in a centred column, header actions as text buttons. `lg:` the chat beside a product summary
  panel (photo, name, price, what's left), which sale-preview turns into its preview.
- **Rendering.** `products/[id]/chat/page.tsx` and the new-product page are server components;
  `ChatScreen` is the client leaf. Messages arrive as `ChatMessageDTO`, rendered from their sentence
  key and the chat's language, or from fact keys and the product's current values for a saved set.
- **Behaviour.** `components/listing/chat/chatApiClient.ts` (new). Hooks, one job each: `useChat`
  (messages, cursor, new-since), `useQuestionWalk` (sections and the open card), `useCardPicks`
  (picks in the offline store), `useChatSets` (send, queue, undo, conflicts, adopt the version),
  `useChatRead` (the read, its timers and `askId`), `useCopyAnswers` (C6). The suggestion reuses
  ai-listing-assist's `useSuggest`; Put on sale reuses listing-drafts' mutation; active seconds
  reuse `useActiveSeconds`.
- **Surfaces.** `QuestionCard` (bulk-photo-drop) in its one-product mode with dots and the review
  list; existing `ResponsivePicker`, `FormDialog`, `Badge`, toasts, `ErrorState`, `LockedAction`.
  New composites in `components/listing/chat/`: `ChatScreen`, `MessageList`, `PhotoSheet`,
  `NumbersCard`, `SuggestionCard`. No new token. English words in `components/listing/chat/chat-copy.ts`
  beside the five-language sentences (D8).

## Gates touched
- `one-repository`: `ProductChat`, `ChatMessage`, `ChatUndo` → `chat.repository.ts`; products and
  their stock through catalog's commands only.
- `module-boundaries`: listing's surface gains `chat/chat.service` for the data-access layer and for
  `recordMessage`'s callers; the chat reaches catalog and content through their surfaces.
- `file-cohesion`: `chat.service.ts` reaches catalog, content and subscriptions; reason recorded.
- `feature-registry`: six org routes (D12), entered by the unit that adds each.
- `route-reachability` / `portal-boundary`: each route's caller is `chatApiClient` or
  `adminChatApiClient`; org and admin guards.
- `db-ops-budget`: a set's statements (D12).
- `overlay-surfaces`: none new — `FormDialog` and `ResponsivePicker` are already allowed.
- Copy scan (ADR-0067): every sentence in `chat-copy.ts`; the five-language test (D8).

## Data model
- [MIGRATION] U1: `ProductChat`, `ChatMessage` (with `setId` unique), `ChatUndo` and their enums;
  `ProductMeasure`'s switch columns. Additive. No change to `bb_write_answers` or `VALUE_SOURCE` (D5).

## API / contract changes
[CONTRACT] `docs/contracts/listing.md`: `ListingQuestion.section`; `ChatDTO`, `ChatMessageDTO`,
`ChatSetInput`, `ChatSetResult` (new version, message id, Undo available), `ChatReadResult`,
`CopyPreviewDTO`; the `Origin` values `assistant` and `copy`. `docs/contracts/catalog.md`:
`patchDraft` and `updateProduct`'s server-only `answerOrigins`. `docs/contracts/content.md`: purpose
`CHAT_READ`.

## Test plan
Cross-referenced to docs/TESTING.md; each name carries its A id.
- **Unit:** section order — minimum, required, type, marketplace; "What is it?" first with no
  category, numbers after it (A2); read reply parsing — an answer outside the permitted set, a fact
  not asked, a number without digits become `NONE`, a `FIELD` holding a phone number is stripped
  (A4); a set "₹500 for 3" saves ₹500 and pack of 3, never ₹167 (A5, Q16), and on a type without
  "Pack of" offers only each or Type it; every chat sentence has five languages (A7, D8); `CHAT_READ`'s
  input on the largest type stays under 4,000 tokens (D4).
- **Integration (disposable database, port stubbed):** "Add product" opens a chat and a photo makes
  the draft and its chat, and two first opens make one chat (A1); a stubbed suggestion fills only
  empty fields and writes its `SUGGESTION` message (A1); Save answers writes three facts through
  `patchDraft` with one version bump and the form reads them (A3, A9); undo restores the set, a set
  changed since is refused, and member A cannot undo member B's later set (Q3); a set resent with its
  `setId` replays and writes one message (D3); three sets queued offline go in order without a
  conflict (A15); a stubbed read of "suti hai" returns Cotton for fabric and saves nothing until
  confirmed, and the confirmed set stores origin `assistant` while a set claiming an `askId` whose
  reply lacks that answer stores `product` (A4, D3); ten reads on one product count zero products
  and replay a seen `askId` uncharged (D4); "dedh sau" → ₹150 confirmed, stored as 15000 paise, with
  stock 5 at a location of the org, and a location of another org refused with nothing saved (A5,
  D7); a product with `assistant` and `copy` answers reads back every answer and a brand correction
  leaves them (D5); copy preview and Copy answers on a kurta copy only its answers with origin `copy`
  (A6); a stubbed read in Gujarati sets the chat's language, and the GET reports English while
  reading is paused (A7, D8); minimum met → ready (A8); a product made in the form opens on its open
  questions (A10); "How do I ship?" → off topic, nothing saved (A11); with the feature off, `read` is
  refused and sets still save, and with suggestions paused the device is told not to read (A12); an
  admin twin's set is from the team (A13); removing a draft removes its chat and keeps the measure's
  switches, and a switch appends its question key (A14, R17); a version conflict by another member
  returns who and the newer copy (A15); another shop's product cannot be copied from (D6); earlier
  messages page 30 at a time (R15); a set stays within its statement budget (D12).
- **Component:** dots, Back, Next and the review list (A3); "Not sent yet" queued offline and sent on
  reconnect (A15); Switch to form saves the picks first and Back to chat returns to the card (A9);
  "Reading your message…" at 3 s and the give-up at 15 s (C1 Slow).
- **Verified manually at 360px, 768px, 1280px:** every C1–C11 state row reachable; A7 in each
  language with someone who reads it.

## Delivery
Built after bulk-photo-drop (programme Q1); it needs listing-drafts U11, ai-listing-assist U7 and
bulk-photo-drop U6 (`QuestionCard`, price sense).
1. **U1 — after bulk-photo-drop U6. [MIGRATION] [CONTRACT]** The conversation: tables, repository,
   the service's read path and `recordMessage`, the chat's upsert, question sections, the measure's
   switch columns, the GET and switch routes and the admin GET (D1, D2, D11, D12 in part). Files:
   `listing/chat/chat.repository.ts`, `listing/chat/chat.service.ts`, `listing/chat/chat.types.ts`
   (all new), `listing/listing-questions.service.ts`, `listing/product-measure.service.ts`,
   `prisma/schema.prisma`, migration, the GET and switch routes under
   `src/app/api/org/[orgId]/products/[id]/chat/` and the GET under `src/app/api/admin/products/[id]/chat/`,
   `server/subscriptions/feature-registry.ts`, `tests/unit/module-boundaries.test.ts`,
   `docs/contracts/listing.md`.
2. **U2 — after U1. [CONTRACT]** Sets with replay and origins, undo, conflicts, the numbers set with
   stock and the pack fact, copy preview and Copy answers, their admin twins, the `SUGGESTION` and
   `PUT_ON_SALE` messages (D1's writers, D3, D5, D6, D7, D9's team). Closes A3, A5's saving, A6, A13,
   A15 server side. Files: `lib/validation/schemas/chat.schema.ts` (new), `listing/chat/chat.service.ts`,
   `listing/chat/chat.repository.ts`, `server/listing/listing-facts.ts`, `server/listing/fill-facts.ts`,
   `server/catalog/admin.product.service.ts`, `server/catalog/product.repository.ts` (`patchDraft`'s
   origins), `content/assist/assist.service.ts` and listing-drafts' put-on-sale service (their
   messages), the sets, undo and copy-preview routes and their admin twins,
   `server/subscriptions/feature-registry.ts`, `tests/unit/file-cohesion.test.ts`,
   `tests/integration/db-ops-budget.test.ts`, `docs/contracts/catalog.md`.
3. **U3 — after U2. [CONTRACT]** Reading: `CHAT_READ`, its prompt, input cap and reply parsing, the
   read route with its replay, the language (D4, D8's language). Closes A4, A5's reading, A7's
   language, A11, A12 server side. Files: `content/writing/writing.types.ts`, `content/writing/prompts.ts`,
   `content/writing/reply.ts`, `listing/chat/chat-read.ts` (new), the read route,
   `server/subscriptions/feature-registry.ts`, `docs/contracts/content.md`.
4. **U4 — after U3.** The chat frame: the pages, the screen, messages and paging, the admin page and
   row actions, Switch to form and Back to chat (C1, C10, C11; D8's frame, D10). Closes A9, A10 on
   screen. Files: `app/(org)/org/[orgId]/products/[id]/chat/page.tsx` (new),
   `src/app/(org)/org/[orgId]/products/new/page.tsx`, `components/listing/chat/` (new: `ChatScreen.tsx`,
   `MessageList.tsx`, `chatApiClient.ts`, `adminChatApiClient.ts`, `useChat.ts`, `chat-copy.ts`),
   `src/components/shared/forms/product/ProductStepsForm.tsx`, the products row menu,
   `server/shared/routes.ts`, the admin product page.
5. **U5 — after U4.** Cards: the photo sheet and suggestion card, question cards with picks held
   offline, sets, undo and the offline queue on screen (C2–C4, C9). Closes A1–A4, A15 on screen.
   Files: `components/listing/chat/` (`PhotoSheet.tsx`, `SuggestionCard.tsx`, `useQuestionWalk.ts`,
   `useCardPicks.ts`, `useChatSets.ts`), `lib/offline/draft-store.ts`,
   `components/listing/QuestionCard.tsx` (bulk-photo-drop U6).
6. **U6 — after U5.** Typed reading on screen, the numbers card, Same as…, ready and marketplaces with
   C8's interim words, the five-language sentences (C5–C8; D4, D6–D9). Closes A5–A8, A11–A14 on
   screen. Files: `components/listing/chat/` (`NumbersCard.tsx`, `useChatRead.ts`,
   `useCopyAnswers.ts`, `chat-copy.ts`), the remove sheet's copy, `unit/chat-copy-languages.test.ts`
   (new).

## Open questions
None for design. The five-language check before release (Q15) and the words in ux.md's "Changes
after sign-off" (C8's interim words, sale-preview Q16; the Undo refusal; "Pack of" missing) are the
owner's.
