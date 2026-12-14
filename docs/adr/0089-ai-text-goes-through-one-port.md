# ADR-0089: AI text goes through one port

- **Date:** 2026-12-13
- **Status:** Accepted (owner, 2026-12-14)

## Context

The ai-listing programme sends sellers' photos, notes, voice notes and videos to a model and gets text back: suggested listings, grouped photos, read answers, transcripts. Until now only pictures were generated, through the port of [ADR-0076](0076-image-generation-goes-through-one-port-and-models-are-data.md), whose inputs and ledger are shaped by aspect, size and output files. Text calls are cheap one by one and expensive in bulk, the seller's words are untrusted input that can steer a model, and an AI reply that reaches a buyer is the platform's publication. The programme's design settled the shape (ai-listing hld.md D4–D6); this records it.

## Decision

1. **Every AI text call goes through `server/content/writing/`**, on ADR-0076's rules: callers speak in purposes and never name a provider; one adapter per provider API, on plain `fetch`; models are registry entries whose price rules carry their source and the dates they apply from; fallback only on availability, never after a refusal.
2. **Each call has a ledger row in a table of its own**, reserved before the call at the call's worst-case cost (output and thinking both capped), settled from the provider's reported usage, kept in integer paise converted from micro-dollars at a stored day's rate. A call we stopped waiting for is recorded as possibly billed and counts. An idempotency key of subject, purpose, attempt and a hash of the inputs makes a retried request replay a call already paid for, while a deliberate second ask is a new call; the attempt is numbered by the server, from an id the caller sends once per ask.
3. **A ledger row names its subject by an opaque key, never a foreign key.** This is a reading of [ADR-0020](0020-money-bearing-records-never-cascade.md): a record of money spent must survive the deletion of what it was spent on (a removed draft, a closed bulk batch) without holding that thing in place.
4. **What the model returns, and what the seller gives it, is untrusted.** Replies are requested in a JSON schema and still parsed field by field against closed sets and the product save's own limits; a field that fails is dropped, never repaired. The seller's words are passed as labelled data, never as instructions. A contact stripper owned by the port removes phone numbers (in Latin, Devanagari, Gujarati and Arabic-Indic digits and in words), emails, UPI ids, handles and links from every free-text field before it leaves the port. The one exception is the transcript of a seller's own spoken words — a voice note's, or a video's read for a suggestion — which goes back only to the seller's own box: its contact details are marked for the seller, not removed, and are stripped from every reply of the purposes that then read those words, and its stored reply is cleared from the ledger once the words are delivered or purged (voice-input D4, D6; video-input D4, D6). Text is rendered as text, never HTML. Price, stock, weight and every detail that could be read two ways come only from the seller's own words, confirmed by them.
5. **One spend guard is asked before every AI call, pictures included**, under a per-shop lock so parallel calls cannot all pass an empty budget. It holds per-purpose monthly limits beneath one ceiling over all AI spend, per-shop money limits, and per-shop product counts kept by the domain that defines a product; the days and months of the limits this decision adds are Indian Standard Time (image enhancement's earlier daily and per-shop windows keep theirs). The ledger's sums count each call once: its settled cost, or its reservation until it settles. Its numbers live in a typed settings module per domain, read from the environment, until a platform configuration replaces the source.
6. **Background purposes may use a cheaper, slower tier of the same model**; a purpose a seller waits on uses the standard tier.

## Alternatives

- **Widen the image port to text.** The least new code, and what a reasonable person would try first. It loses because the image port's request and ledger are shaped by aspect, size and output files: text would fill them with nulls, and the image ledger's sums would mix two kinds of spend that have different limits.
- **A vendor SDK (Vercel AI SDK, Google's GenAI SDK).** Less code for structured output and retries. Rejected for the reasons ADR-0076 gave for images: it hides the request, makes the provider a dependency of callers, and the one thing we need most — a cost known before the call — it does not provide.
- **Run every AI call on the worker.** Simpler to bound and retry. Rejected for one product's suggestion, which a seller waits a few seconds for; a job and a poll would add latency and a second failure mode for no gain.
- **Repair a reply that almost parses.** Recovers more suggestions. Rejected: a repaired category or answer is one the model did not give, and the seller would be told it did.

## Consequences

- ✅ Every model, price and limit can change without touching a caller, and every rupee spent on AI is in one of two ledgers.
- ✅ A buyer never sees text the model wrote that the port did not check and the seller did not keep.
- ⚠️ Every new AI use is a new purpose with its own schema, caps and tests before it can run.
- ⚠️ Prices are typed in from the provider's page with a date; a price change is a registry edit someone must make.
- ⚠️ Until the platform configuration exists, changing a limit is an environment change and a restart.
