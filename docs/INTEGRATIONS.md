# INTEGRATIONS.md — external-service behaviour

- **Verified:** 2026-12-23
- **Covers:** `server/payments/providers/*/`, `server/shipping/providers/*/`, `server/notifications/**`, `server/catalog/object-store.ts`

## Purpose
What the services we depend on actually do — the behaviour that is not derivable from our code and not obvious from their documentation. Payment, courier, and platform quirks belong to no single domain and outlive any one call site, so they live here rather than in a comment.

**This is not a list of our defects.** It records how someone else's system behaves. When something here explains a constraint on our design, it is cited from the relevant ADR or spec.

**Add to it whenever a spike or an incident teaches something durable.** An entry that saves one hour of rediscovery has paid for itself. Mark anything unverified as such rather than stating it confidently — a wrong entry here is worse than a missing one, because it will be trusted.

---

## Razorpay (payments)

**The `notes` round-trip is a string contract the compiler cannot check.** Our order id
travels to Razorpay in `notes` at gateway-order creation and comes back in every
payment webhook. The key is `RAZORPAY_NOTES_ORDER_KEY` (`server/payments/notes.ts`),
used by both sides and pinned by a test — because creation once wrote `orderId` while
the webhook read `localOrderId`, and every webhook silently no-op'd while returning
200. Razorpay also caps `notes` at 15 keys / 256 chars per value.

- **Amounts are integer paise.** `₹499.50` is `49950`. This is a large part of why we store money the same way ([ADR-0004](adr/0004-money-as-integer-paise.md)) — the boundary already wants integers, so converting late was losing precision for nothing.
- **`notes` is a free-form key-value bag** attached at order creation and echoed back on webhook payloads. It is the mechanism for correlating a gateway payment to our order — and it is a **string-keyed contract that no compiler checks**. The key written at creation and the key read at webhook time must match exactly; there is no error if they do not, because a missing key is simply `undefined`. Assert the round trip in a test ([payment-confirmation](specs/payment-confirmation/) D6).
- **Two different signatures, computed differently:**
  - *Client-return verification* — HMAC-SHA256 over `<gateway_order_id>|<payment_id>` with the **key secret**.
  - *Webhook verification* — HMAC-SHA256 over the **raw request body** with the **webhook secret** (a separate value from the key secret). The body must be verified *before* parsing; parsing and re-serialising changes the bytes and the signature will not match.
- **A signature attests that a payment occurred against a gateway order.** It says nothing about the amount matching *our* order's total. The amount check is a separate, mandatory step ([ADR-0002](adr/0002-server-holds-pricing-authority.md)).
- **Webhooks retry on non-2xx**, which is what makes failing loudly safe — but only if the handler is idempotent, or a retry duplicates side effects.
- **Test vs live keys are distinguishable by prefix** (`rzp_test_` / `rzp_live_`). Worth asserting in a startup check: a test key in production fails silently in the sense that nothing errors, it just never takes money.
- **The dashboard's webhook delivery log** records every attempt and our response. It is the first place to look when a confirmation did not arrive — before reading our own logs.
- Test card `4111 1111 1111 1111` works in test mode.
- **Refunds take a `receipt`, which Razorpay's refund docs (read 2026-10-30) say "is treated as an idempotency key" per payment;** no idempotency header is documented. A refund call that times out may still have refunded, so we never retry blind: `GET /payments/{id}/refunds` is read first and the refund carrying our receipt is adopted (order-fulfilment D17). A refund can come back `failed`, which moved no money. **Unverified against live keys** — confirm the receipt dedupe on the first real refund.

## Shiprocket (courier)

- **The API credentials are a separate "API user", not the dashboard login.** Created in the Shiprocket dashboard under *Settings → API → Configure → Create an API User*, and the email **must differ from the registered account email** — reusing it is rejected. The dashboard itself signs in by mobile and OTP, so there is no dashboard password to reuse even if one wanted to. This costs an hour the first time, because the failure looks like wrong credentials rather than the wrong *kind* of credentials.
- **Auth is a bearer token with an expiry**, obtained by posting the API user's email and password. Their 240-hour validity is what `TOKEN_EXPIRY_HOURS` in `providers/shiprocket/shiprocket.config.ts` mirrors. It is not a long-lived API key, so the token must be cached, its expiry tracked, and re-authentication handled — a 401 mid-session is normal operation, not an error condition. This is why credentials rather than a key are stored ([shipping ADR-0002](../server/shipping/adr/0002-credentials-via-admin-not-env.md)).
- **Rate requests are priced on weight** in kilograms, with origin and destination pincodes. Serviceability is per-pincode-pair, so a rate response can legitimately be empty rather than an error.
- **Status vocabulary is theirs and is finer-grained than ours**, and they can add to it. Normalised on entry ([shipping ADR-0003](../server/shipping/adr/0003-normalise-carrier-status-on-entry.md)).
- **Webhooks carry no signature; they carry a token.** The webhook settings (Settings → Additional Settings → Webhooks) take a URL, an auth token type (`x-api-key`) and a token, sent on every delivery in that header (confirmed in the dashboard, 2026-11-01). **The URL may not contain "shiprocket", "kartrocket", "sr" or "kr"**, which is why ours is `/api/webhooks/shipping/courier`. There is one webhook URL per account: pointing it at us replaces whatever was there. `server/shipping/courier-token.ts` compares it in constant time with `SHIPROCKET_WEBHOOK_TOKEN` before the body is read, and the route answers 401 without it, so a forged "delivered" cannot release a payout (order-fulfilment D9). A shared token is weaker than a body signature (it does not bind the payload), so keep it long, random and out of logs. A replayed update is harmless: every move and notice is idempotent.
- **`etd` is their delivery estimate**, `"YYYY-MM-DD HH:mm:ss"` in India time, beside `awb` and `shipment_status` in the webhook body. Its India day replaces our ETA when it differs (order-fulfilment D10, Q6). ⚠️ *Unverified* — from their published sample payload, not a captured one; check the first real update's body on the conflict list or `ShippingEvent`.
- **"PICKED UP" is what the webhook says once the courier has the parcel**; "PICKUP SCHEDULED" and "OUT FOR PICKUP" come before and leave a booked parcel where it is.
- **Rate lookups are slow and rate-limited**, which is why quotes are cached (`ShippingRateCache`).
- **A label link is an S3 object on Shiprocket's bucket** (`kr-shipmultichannel-mum.s3.ap-south-1.amazonaws.com`), or a `shiprocket.in` page. ⚠️ *Unverified* — taken from community examples, not their docs; `server/shipping/label.ts` holds the allowlist the booking form checks against (order-fulfilment D7). Confirm on the first real booking and widen the list there.
- **Booking and rate quoting are separate calls.** A rate quote is not a reservation — the price can change between quoting and booking, which is the source of shipping-fulfilment (`planning-archive-2026-11-25:docs/specs/shipping-fulfilment/`) Q2.

## Resend (email)

- **`onboarding@resend.dev` sends without domain verification**, which is what makes local development work with no DNS setup. It cannot be used in production.
- **A production sending domain needs SPF, DKIM, and DMARC records.** Without them mail is accepted by Resend and then filtered by the recipient — so a "successful" send is not a delivered email. This is the most common cause of "the confirmation email didn't arrive".
- **Sending is a network call that can be slow.** ⚠️ Awaiting it inside a request handler makes response latency depend on it; where that latency differs between two code paths, it becomes observable. Prefer dispatching outside the response path.
- **A send takes an `Idempotency-Key`** (the SDK's second argument, `{ idempotencyKey }`): Resend sends once per key, which is what makes a send from an at-least-once job safe to retry. Keys are remembered for 24 hours, per Resend's documentation; a job redelivered later than that would send again.

## Cloudflare Tunnel (the way in)

The only route from the internet to the site since 2026-12-08 ([ADR-0087](adr/0087-the-site-is-self-hosted-in-mumbai-and-released-blue-green.md)).
`cloudflared` on the machine dials out to Cloudflare, so no web port is open and the origin address is never public.

- **It lives under Zero Trust, which must be activated first**, on its Free plan. Activation asks for a card and
  consent to bill usage beyond the free limits (Access seats past 50); tunnel traffic itself is not metered.
- **The connector token is a credential.** Anyone holding it can attach a machine to the tunnel and receive its
  traffic. If it is ever shown anywhere, rotate it in the tunnel's settings, then `cloudflared service uninstall`
  and `service install <new token>` on the machine: the running service keeps the old one until reinstalled.
- **Install it as a service, once.** `cloudflared service install <token>` (systemd) survives logout and reboot.
  `cloudflared tunnel run --token …` in a terminal starts a second connector. A package-manager install never
  updates itself: `apt-get upgrade cloudflared` is ours.
- **A route is a "Published application"**: hostname → `http://127.0.0.1:3000` (plain HTTP to the proxy on
  loopback; Cloudflare holds the certificate). Adding one creates a proxied DNS record of that name, and fails
  while another record has it, so the old A or CNAME is deleted first.
- **Nothing redirects the bare domain any more.** Vercel sent `bhendi-bazaar.com` to `www`; on the tunnel both
  would serve the site, splitting sign-in cookies (`NEXTAUTH_URL` is `www`) and search ranking. A Redirect Rule
  (template *Redirect from Root to WWW*, 301, path kept) does it.
- **`cf-connecting-ip` is the caller's address**, and trustworthy only because nothing reaches the container
  except through the tunnel (`RATE_LIMIT_CLIENT_IP_HEADER`).
- Its ICMP warnings at start (`ping_group_range`) concern pinging through the tunnel and do not affect HTTP.

## Oracle Cloud (the machine)

- **Always Free A1 is arm64**: 2 OCPU, 12 GB, Mumbai. Every image is built natively on an arm64 runner;
  `sharp`'s binary is traced for the platform that built it, so an amd64 build would not run.
- **A Pay As You Go account keeps Always Free resources free** and is not subject to idle reclamation, which an
  always-free-only account is.
- **The firewall allows SSH only** (`infra/worker/provision.sh`); the site needs no inbound port because of the tunnel.

## Vercel (retired 2026-12)

Hosted the site until the team used its Hobby Active CPU (4 hours) and was paused on 2026-12-08. What it taught,
recorded in ADR-0087: a cold start cost about 2.5 s of CPU against 20–36 ms for a warm render, and each of some 188
monthly deploys started cold. Hobby also forbids taking payments. The project is kept, not deleted, until the
database's ownership in Prisma's console is confirmed (OPERATIONS.md, Infrastructure). Its GitHub app still posts
a failing "Vercel" status on every commit; disconnecting the project's Git repository stops it.

- **Upstash provisioned through its integration is named `KV_REST_API_URL` / `KV_REST_API_TOKEN`**, not the
  `UPSTASH_REDIS_REST_*` names in Upstash's documentation; the code still accepts the old names. The VM uses a
  store created in Upstash's own console, under `RATE_LIMIT_STORE_URL` / `RATE_LIMIT_STORE_TOKEN`.

## Cloudflare R2 (storage)

The current image store ([ADR-0028](adr/0028-images-live-in-cloudflare-r2.md)). One seam,
`server/catalog/object-store.ts`, owns every write, delete and URL derivation; reads never pass
through our code, so there is no metered egress path to exhaust.

- **R2 has no egress meter**, which is the whole reason for the move. Class A/B operation counts
  and stored bytes are what to watch, not transfer.
- **The public base URL is configuration, not derivation.** `R2_PUBLIC_BASE_URL` is a separate
  variable from the credentialed S3 endpoint — an `r2.dev` subdomain while developing, a custom
  domain in production. Deriving the public URL from the S3 endpoint produces URLs that need
  credentials to read.
- **`next.config.ts` reads that variable for `images.remotePatterns`.** A host missing there makes
  every image 404 *at the optimizer*, with no error in the app logs and no error in R2's — the
  failure is silent on both sides.
- **A browser gets a presigned PUT, never a token.** `presignUpload` signs the path *and* the
  `content-type`, so a presigned URL cannot be replayed to write a different object or a different
  media type. Objects are written `immutable` with a one-year `max-age`, which is only safe because
  every stored pathname carries a timestamp or random suffix — a caller-controlled, predictable
  path would let an upload overwrite an existing object.
- **`aws4fetch` signs the requests**, not the AWS SDK — one file against two verbs
  ([DEPENDENCIES.md](DEPENDENCIES.md)).

## Vercel Blob (gone)

The previous store. The package, the migration script and the hostname's entries in
`next.config.ts` and the CSP were all removed once the store began answering `403` to its own
contents — at that point nothing could be recovered from it, so nothing was left to keep it for.

Its lesson outlives it, and applies to any metered store: Blob meters **data transfer out**, and on
the free tier an overrun *blocks* rather than bills — every product image goes blank, including your
own ability to read the store, which is what makes exporting after the fact impossible. A row may
still hold one of those dead URLs; [OPERATIONS.md](OPERATIONS.md) has the query and the remedy.

## Marketplaces and feeds (Google and Meta feeds live; marketplaces not yet)

Checked 2026-09-29 while spiking `listing-schema`. Recorded because the four routes are four
different kinds of thing, and the difference decides the order they are worth building in.

- **A feed file at a URL serves Google and Meta together.** Both fetch a file on a schedule
  rather than being pushed to, and Meta accepts XML in Google's own RSS namespace, so one
  artefact feeds both. No approval, no credentials, no partner agreement — the cheapest
  publishing route by a wide margin. Meta requires images of at least 500×500 and prefers
  square, which `MEDIA_SURFACES.social` already produces. Google's Content API for Shopping
  shuts down on 18 August 2026 and the Merchant API replaces it, but that affects programmatic
  integrations only: a scheduled fetch of a hosted file is unaffected.
- **Flipkart is self-service.** A registered seller creates an application in the Seller
  Dashboard, receives an application id and secret, and takes a token through client
  credentials. Listing management is publicly documented.
- **Amazon is gated on a paid account.** The Selling Partner API requires a **Professional**
  selling account; an Individual account cannot use it at all. After that a private developer
  registration and a self-authorised draft application are enough — no public listing needed.
- **Meesho has no public publishing API.** Catalogues go up through the supplier panel as a
  per-category bulk template, with a quality check of roughly 72 hours. Third-party
  integrators hold partner access; nothing is documented for us to use.
- **ONDC is not a channel in this sense.** A seller does not publish to it: one either joins
  the network as a seller participant speaking the Beckn protocol, or lists through one that
  already has. For this platform that is a question about the platform, not about pushing one
  product, and it belongs in its own decision.

### The shopfront feeds

`/feeds/google.xml` and `/feeds/meta.xml` ([shopfront-feeds](specs/shopfront-feeds/)) are
registered by hand — a scheduled-fetch data source in Merchant Center, a scheduled data feed in
Commerce Manager. Each is built on the request, lists only shops that turned that channel on, and
is empty while `BLOCK_CRAWLERS` is set. Google also crawls each product page and pauses an item
whose page price differs from the feed until its next fetch. Meta's 500×500 image minimum is not
enforced by the feed: it sends the stored cover, so a smaller photograph is Meta's rejection to
report.

### What each platform asks for in a listing

Read off thirty-four of the platforms' own bulk-upload templates on 2026-10-01, for the categories
this store sells. The templates and the data extracted from them are in
[listing-node-templates](../listing-node-templates/); this section is the conclusions. An earlier
version of it, written from the published specifications alone on 2026-09-29, estimated a shared
core that included colour and size. The templates disagreed, and what follows is measured rather
than inferred.

**Field counts are theatre; required counts are the constraint.** Amazon declares 390 fields
across the ten product types in one workbook and requires 18, with 187 conditional on other
answers. Flipkart declares 66 to 132 per vertical and requires 19 to 32. Meesho declares 35 to 84
per category and requires 23 to 40, so **Meesho is the binding constraint on a listing form, not
Amazon.** Flipkart encodes a field's requirement level as a cell *colour* rather than a value —
blue mandatory, purple conditional, yellow recommended, green optional, grey filled by Flipkart —
decoded against the legend each workbook carries on its own summary sheet.

**The three-platform core is thirteen fields, and it is barely descriptive.** Present in every
node on all three: the seller's own code, description, maximum retail price, stock, brand, images,
tax code, country of origin, manufacturer, packer, importer, net weight, and a key grouping
variants together. Colour and size are *not* in it. Nine of the thirteen are things a shop states
once rather than per product, which is why they belong to the seller profile.

**A field name agreeing is not its values agreeing — and that holds inside one platform.**
Flipkart's own colour list differs per node: sixteen values in all eleven nodes that have one,
nineteen more in only some. Its `Size` is three incompatible scales under one label — thirty-seven
mixed age bands and letters for an abaya, five words for a mat, forty-five numbers for a ring.
`Fabric` and `Material` are the same question asked of cloth and of everything else. Across
platforms Google and Meta remain the closest pair, Meta accepting feeds in Google's namespace and
still disagreeing on values: Google writes `in_stock`, Meta `in stock`; Google offers five age
groups, Meta seven. Only a barcode, an HSN code and an ISO-2 country genuinely agree
([ADR-0045](adr/0045-channel-mappings-are-versioned-data.md)).

**A platform's category sometimes holds what another keeps in a field.** Flipkart has one
`abaya-burqa` node with `Type` in {Abaya, Burqa, Naqab}; Meesho has four separate categories. Bags
are the same — Flipkart splits `bag`, `hand-messenger-bag` and `sling-bag` with `Type` values
inside each, Meesho splits Backpacks, Handbags and Cross-Body. The mapping is therefore
many-to-many and must be allowed to resolve to nothing: `Tote` appears in the `Type` list of two
Flipkart nodes, and a standalone hijab appears in none. Flipkart's `mat` node carries
`Type = Prayer`, so a prayer mat is that node rather than a category.

**Variant axes are declared per node and no two agree.** Flipkart: size for an abaya; capacity and
colour for a bag; plating, size and colour for a ring; set and quantity for incense; brand size
and brand colour for a trouser. An axis assumed in code would be wrong for most categories.

**Sizes are asked for as measurements more often than as labels.** Meesho requires `Bust Size` and
`Length Size` on an abaya and offers no size field at all on palazzos or trousers, where it asks
`Length` instead. Across its nineteen nodes, twelve require a measurement, seven require none, and
**none requires a size label without also requiring measurements.** Flipkart's `trouser` node
resolves a size through Ideal For, then a `Qualifier` naming the scale — Regular, Number, Euro, UK,
US, Kids — then the allowed value, so it treats "which scale" as its own field. `Free` is a
permitted value on every category this store sells.

**Checked against Google and Meta too, on 2026-10-03, because they publish first.** The
vocabulary was derived from the three marketplaces' templates, and the shopfront channels are the
ones that reach a buyer first — a feed file needs nobody's approval
([ADR-0041](adr/0041-a-channel-is-classed-by-where-the-sale-completes.md)). Google requires more
of apparel than of any other category, and a single missing attribute is an immediate
disapproval: `color`, `size`, `gender`, `age_group`, plus `item_group_id` on every variant.

Eight of the ten are already carried. The interesting one is that **`Ideal For` answers two of
Google's questions at once**: the marketplaces ask a single question whose values are Men, Women,
Boys, Girls, Baby Boys, Baby Girls, Kids and Unisex, which Google splits into `gender`
(male/female/unisex) and `age_group` (newborn/infant/toddler/kids/adult). So `age_group` is a
mapping of an answer we already hold, not a fact we are missing — one canonical question, two
channel fields, which is what the adapters are for.

`size` is required for apparel and we derive rather than store it; `Free Size` is an accepted
value and is what everything this store sells resolves to. `condition` is required only when a
product is *not* new, so for this store it is a constant in the Google adapter rather than a
product fact — it becomes one the day anything used or refurbished is sold.

**Two gaps remain, both access rather than research: Meesho publishes no bakhoor or incense
template in the set downloaded, and Flipkart's attar node was not exported. Everything else the
Indian marketplaces keep behind a seller login, which is why the templates had to come from the
owner's own accounts — the public Flipkart listing API is offer and logistics only, and Myntra the
same shape. Meesho publishes no API schema but its templates carry a `Validation Sheet` holding
every permitted value, which is the richest value source in the set: 185 distinct colours against
Flipkart's 35. Its `Brand` field is optional and drawn from a per-category registry of brands
already enrolled, so a shop's own brand must be registered with Meesho before it can be named. Amazon publishes the mechanism rather than the schemas:
a JSON schema fetched per product type, whose stated required list is not the real one because
conditional rules add requirements as attributes are filled.

### What it takes to act for many sellers

Checked 2026-09-29. The distinction that decides the cost is **acting for our own one account** versus
**software many sellers each authorise against their own account**. The second is what a connector is,
and it is a different licence class on every platform that has one.

| Platform | Multi-seller | The gate |
|---|---|---|
| Google Merchant | Yes, two shapes | Self-serve. An OAuth verification review, 3–5 business days. Google names marketplaces as an eligible profile and recommends *account relationships with services*, a two-sided handshake where the merchant keeps their own account, over sub-account aggregation |
| Flipkart | Yes, documented | A separate *Third Party Access* programme from the seller's own *Self Access*. Register at the partner portal, verification call within 72 hours. Sharing a seller's own credentials with a partner is a permanent ban |
| Meta | Yes, the "tech provider" model | App Review plus Business Verification. Free, deterministic, rejection-prone. Until verified, other businesses cannot grant the permission at all |
| Amazon | Yes, a *public* application | Solution Provider Portal registration: business registration number, government ID, a video identity call, a security questionnaire, and a **publicly reachable website describing the service**. Sellers must be on the **Professional** plan. Restricted roles touching buyer data add an architecture review and a security assessment measured in months |
| Meesho | In practice only | No public API, no self-serve, no OAuth. An integrator is whitelisted by relationship, then each seller is enabled by email. A calendar dependency, not an engineering one |
| Myntra | No programme found | Real public API docs, but per-seller shared secrets and no partner tier. Behind a curated brand approval of two to six weeks |
| Ajio, Nykaa | No | No public developer programme. Per-seller username and password issued by the platform |

The Amazon developer fee announced in November 2025 was **cancelled on 12 May 2026**; access is free
again. Re-check before committing to a plan that depends on it.

Two facts that shape the machinery rather than the paperwork. **Amazon pushes notifications only to an
Amazon queue or event bus, never to a plain HTTP endpoint**, so consuming its order events means holding
an AWS account and either polling that queue from our worker or bridging it back to an endpoint.
**Flipkart posts to a URL we host**, signature-authenticated, but enabling it is a support ticket per
seller that asks for a security test certificate for the receiving URL. Everything else polls.

- **Myntra, Ajio and Nykaa** are invite-only partner programmes. Relevant to what this store
  sells, worth a name in the vocabulary, not worth chasing.

### Connecting a seller: what the two APIs actually do

Checked 2026-10-15 against the providers' own docs, with both partner approvals in hand (Flipkart
third-party app; Amazon public developer, app in Draft). This is the behaviour a connector has to
absorb; sources are [Flipkart's FMSAPI](https://seller.flipkart.com/api-docs/FMSAPI.html) and
[listings v3](https://seller.flipkart.com/api-docs/listing-api-docs/LMAPIRef.html), and Amazon's
[website authorization](https://developer-docs.amazon/sp-api/docs/website-authorization-workflow),
[Listings Items](https://developer-docs.amazon/sp-api/docs/building-listings-management-workflows-guide)
and [deprecations](https://developer-docs.amazon/sp-api/docs/sp-api-deprecations) pages.

**Authorisation.**

| | Flipkart | Amazon |
|---|---|---|
| Consent | `api.flipkart.net/oauth-service/oauth/authorize`, `scope=Seller_Api`, `state` | `sellercentral.amazon.in/apps/authorize/consent?application_id&state`, plus `version=beta` while the app is Draft |
| Exchange | **GET** `/oauth-service/oauth/token?grant_type=authorization_code&code&redirect_uri&state`, Basic auth `appId:secret` | POST `api.amazon.com/auth/o2/token`; the code lives 5 minutes |
| Lifetimes | Access 60 days, refresh 180; a refresh within 21 days of expiry returns a **new** refresh token, which must replace the old | Access 1 hour; the refresh token must be **re-authorised every 365 days** (Amazon emails the seller 30 days ahead), and again whenever a role is added |
| Who authorised | **Not returned.** No documented identity endpoint, so the seller must be bound to `state` before the redirect | `selling_partner_id` arrives on the redirect |
| Revoke | No endpoint documented | The seller revokes in Seller Central |

Amazon no longer requires AWS IAM or SigV4 signing (since 2 October 2023); India is the **Europe**
endpoint, `sellingpartnerapi-eu.amazon.com`. An unlisted public app may hold **25** seller
authorisations; Appstore listing, which Amazon requires of public apps, lifts the cap and takes three
to four weeks.

**Redirects match character for character.** Both marketplaces compare the `redirect_uri` we send with
the registered list exactly: scheme, host (`www` or not), path. Ours is built from `NEXT_PUBLIC_APP_URL`,
which in production is `https://www.bhendi-bazaar.com`, so the first live connect (2026-10-21) failed
with Amazon's `MD5101` until the `www` callback was registered. Amazon takes several redirect URIs and
lets you add one; **Flipkart takes one and does not let you edit it**, so a wrong one means a new app
and new credentials. Register the host the app actually uses, before the first test.

**Listing.**

- **Flipkart cannot create a product.** `POST /listings/v3` lists against an existing `product_id`
  (FSN); no catalogue API is public. A new product goes up through the seller's own dashboard
  template, and the listing is linked afterwards. Separately: `POST /listings/v3` silently overwrites
  an existing SKU, while `/listings/v3/update` errors on a missing one; price and stock each have their
  own update endpoint; every call takes at most 10 SKUs and returns 200 with a result **per SKU**, so a
  partial failure is never an HTTP error. `POST /listings/v3/search` pages a seller's whole catalogue
  with FSN and SKU, 500 at a time, which is how existing listings are found.
- **Flipkart location ids come from an unpublished "Onboarding API".** Stock is set per `location_id`;
  the practical source is an existing listing's details or a shipment.
- **Amazon can create a product.** `putListingsItem` with `requirements=LISTING` creates one;
  `LISTING_OFFER_ONLY` sells against an existing ASIN. The required attributes come from the Product
  Type Definitions schema, which grows conditional requirements as fields are filled.
  `mode=VALIDATION_PREVIEW` validates without persisting, which is the only realistic test: the
  sandbox is static for this API.
- **Amazon accepts now and decides later.** A submission returns `ACCEPTED`; issues found downstream
  arrive by notification or by polling `getListingsItem(includedData=issues)`. Time to live is not
  documented.
- **Amazon wants a GTIN** unless the brand holds an exemption, approved in Seller Central, after which
  the listing must name exactly the approved brand and set
  `supplier_declared_has_product_identifier_exemption`. Images are public URLs, so ours qualify.
- **Amazon's XML and flat-file feeds were removed on 31 July 2025.** Bulk goes through
  `JSON_LISTINGS_FEED`; per-item calls suit under about 1,500 items per five minutes. Listings calls
  run at 5 requests per second per seller-and-app pair; a 429 is retryable with back-off.

**Reading a shop's listings** (checked 2026-10-21, for channel-import).

- **Amazon** `searchListingsItems` needs only the Product Listing role (ours), takes `marketplaceIds`
  and `includedData` (summaries, offers, fulfillmentAvailability, relationships, issues…), pages 20 at
  a time at 5 requests per second, and **stops at 1,000 results**; paging tokens expire in 24 hours
  and break if a filter changes between pages. A full catalogue comes from the
  `GET_MERCHANT_LISTINGS_ALL_DATA` report, which our roles may request, one marketplace per report.
  Variation parents carry `childSkus` under `relationships`. Stock is per fulfilment channel:
  `DEFAULT` is seller-fulfilled, `AMAZON_IN` is FBA. `status` may be empty.
- **Flipkart** has no single call with everything. `POST /listings/v3/search` walks every SKU and FSN,
  500 per page, by `next_page_id` while `has_more`; `POST /listings/v3/details` gives title, price, tax,
  status and per-location stock, 10 SKUs at a time, with no image; `POST /listings/v3/product/search`
  (20 per batch, by `internalState`) is the only one returning an image URL and the **`sellerId`** —
  the one way to recognise the same Flipkart account in two shops. **Checked on production, 2026-10-21:** our third-party app gets 404 from
  `product/search`; `listings/v3/search`, `listings/v3/details` and `GET /listings/v3/{sku}` answer 200
  (channel-import Q20). Price units (rupees or paise) are
  not documented, and no rate limit is published.

**Detecting a sale.**

- **Flipkart** polls `POST /v3/shipments/filter`, or receives signed webhooks (`X_Authorization:
  FKLOGIN`, SHA-1 over date, URL, method and secret) delivered **at least once**. Enabling webhooks is
  a support ticket asking for a VAPT certificate and an NDA.
- **Amazon's Orders API v0 is deprecated** (28 January 2026) and is removed on **27 March 2027**. New
  code uses `searchOrders` (2026-01-01), which returns SKU and quantity under the roles we hold and
  needs no Restricted Data Token; buyer details need restricted roles we did not request.
  Notifications go only to SQS or EventBridge, so without an AWS account a sale is found by polling.

**Stock and orders, checked on production 2026-10-29 (inventory-sync Q12, read-only).** Flipkart:
`GET /locations/allLocations` answers (the shop has one location), listing details carry stock per
location id, `POST /v3/shipments/filter` answers, and `POST /listings/v3/update/inventory` accepts
our app (an empty body is accepted and changes nothing). Amazon: `orders/v0/orders` and
`orders/2026-01-01/orders` answer under our roles; `supplySources` is refused (403), so multi-location
inventory is not ours to use and a listing has one seller-fulfilled (`DEFAULT`) quantity;
`patchListingsItem` with `mode=VALIDATION_PREVIEW` returns `VALID` for a quantity patch.

**Editing and creating a listing, checked 2026-11-02** (channel-listings, marketplace-publish), from
Amazon's Listings Items 2021-08-01 and Product Type Definitions 2020-09-01 models and guides, and
Flipkart's [listings v3](https://seller.flipkart.com/api-docs/listing-api-docs/LMAPIRef.html).

- **Amazon edits by patch, never put.** A put replaces the whole listing and drops what it leaves out.
  Patch operations are per top-level attribute; price is a `merge` of `purchasable_offer` with its
  selectors (`marketplace_id`, `currency`, `audience`), where a sub-attribute set to null is removed.
  Amazon has no pause: ending the offer (`end_at`) takes a listing off sale and keeps it; `deleteListingsItem`
  removes the SKU for good. MRP is `purchasable_offer.maximum_retail_price`, Amazon.in only.
- **Accepted is not live.** A put or patch answers `ACCEPTED` or `INVALID` with issues; later problems
  come only by polling `getListingsItem(includedData=summaries,issues)` without an AWS queue. An issue
  carries code, message, severity (ERROR, WARNING, INFO), categories and, only sometimes,
  `attributeNames`. `summaries.status` holds `BUYABLE` when on sale.
- **Without Brand Registry an edit may not show.** Amazon merges every seller's contribution to a page
  and may keep another's title or photos while still answering ACCEPTED; `getListingsItem` attributes
  echo what we sent, `summaries.itemName` what the page shows.
- **A new page needs a barcode or the brand's exemption** (`supplier_declared_has_product_identifier_exemption`,
  approved once per brand in Seller Central). A category needing approval comes back as an issue in
  `QUALIFICATION_REQUIRED`. `mode=VALIDATION_PREVIEW` checks without creating, is rate-limited, and does
  not prove approval. Variation themes are read from the type's schema (unused ones were removed in 2025);
  the schema link lives seven days. Listings calls run at 5 a second per seller and app.
- **Flipkart edits price and status only.** `POST /listings/v3/update/price` takes `product_id`, `mrp`,
  `selling_price` (whole numbers) and `currency`; `POST /listings/v3/update` sends the whole listing
  back with `listing_status` ACTIVE or INACTIVE. Title, photos, features and description belong to its
  catalogue and change only in Seller Hub, with about two days of checking; no API creates a product.
  Each SKU answers on its own with status, `errors` and `attribute_errors`; an inactive listing carries
  no reason we can read. No rate limit is published.

**Paid.** Flipkart's Reports API (settlement and fulfilment reports) is a paid partner service;
nothing public marks listings, inventory or shipments as paid, and the partner dashboard's metered
plans should be confirmed with `api-partner-support@flipkart.com` before relying on them.

## Image generation (Cloudflare AI, fal)

The services that paint pixels for us. Reached from `server/content/providers/` today; the provider-neutral
module is generation-foundation (`planning-archive-2026-11-25:docs/specs/ai-images/generation-foundation/`). Checked against Cloudflare's docs
2026-11-20 (pricing page dated 2026-11-18). **Prices move; recheck before relying on one.**

**Cloudflare: one account, two kinds of model.**
- **Third-party models** (Google, OpenAI, ByteDance, BFL, Bria, others) go through
  `POST https://api.cloudflare.com/client/v4/accounts/{account}/ai/run` with `Authorization: Bearer {token}` and
  a JSON body `{"model": "google/nano-banana-pro", "input": {…}}`. The documented reply is
  `{"state": "Completed", "result": {"image": "<url>"}, "gatewayMetadata": {…}}`: **a link to fetch, not bytes**.
  Every documented example is synchronous. No other `state` values and no polling endpoint are documented, so
  async behaviour is **unverified**.
- **Nano Banana Pro's input:** `prompt`, `image_input[]` (**at most 3 references**, where fal allows 14),
  `aspect_ratio` (1:1, 3:2, 2:3, 3:4, 4:3, 4:5, 5:4, 9:16, 16:9, 21:9), `image_size` (1K, 2K, 4K) and
  `output_format` (jpg, png, webp). Whether a reference is a URL or base64 is **not stated**. Price: $2 per 1M
  input tokens and $120 per 1M output tokens.
- **Hosted `@cf/` models** (`@cf/black-forest-labs/flux-2-klein-4b`, `-9b`, `flux-2-dev`) take a **multipart**
  input (`{"multipart": {"body", "contentType"}}`) and answer with **base64 in JSON** (`image`). Their field
  names (prompt, reference images, width, height, steps), the REST path, and klein-9b's reference limit are
  **not documented**. Read them from a live call before writing the adapter. Zero data retention for both.
- **Hosted prices (neurons).** 10,000 neurons a day are free (resetting 00:00 UTC), then $0.011 per 1k.
  klein-4b costs $0.000059 per input 512² tile and $0.000287 per output tile (≈$0.002 an image).
  klein-9b costs $0.015 for the first MP, $0.002 per extra MP and $0.002 per input MP (≈$0.02).
  flux-2-dev is billed **per step** ($0.00021 per input tile and $0.00041 per output tile, per step), and its
  default step count is **not published**.
- **Neither reply reports cost or usage** in what is documented. Cost therefore has to be computed from a
  declared price rule, not read back.
- **Unified billing** passes provider prices through with no markup and adds a **5% fee on credits bought**.
  It accepts a non-prepaid card only (no PayPal, Apple Pay or Google Pay). An Indian card's forex markup is extra.

**Gemini API directly (`IMAGE_GEN_GEMINI_API_KEY`).** Checked 2026-11-21; the docs moved from
ai.google.dev to aistudio.google.com, and the pricing table was read as a summary, so **recheck prices**.
- **The image docs now show the Interactions API**, `POST https://generativelanguage.googleapis.com/v1beta/interactions`
  with `x-goog-api-key`, not `generateContent`. Body: `{"model", "input": [{type:"text"}, {type:"image",
  mime_type, data:<base64>}…], "response_format": {type:"image", aspect_ratio, image_size}}`. Sizes are
  uppercase (`1K`, `2K`, `4K`); lowercase is rejected. The reply carries base64, at `output_image.data` or
  in a `steps[].content[]` block of `type: "image"`. Synchronous; a Batch API halves the price.
- **Model ids:** Nano Banana Pro `gemini-3-pro-image`, Nano Banana 2 `gemini-3.1-flash-image`, Nano Banana
  2.1 `gemini-nano-banana-2.1` (newest), 2 Lite `gemini-3.1-flash-lite-image`.
- **Up to 14 references** for Pro, 2 and 2.1 (Pro: 6 objects, 5 characters, 3 style). The gateway's route
  to Pro takes 3.
- **Prices (per 1K image):** Pro $0.134 (+$0.0011 per input image), Nano Banana 2 $0.067, 2.1 $0.0336.
- **No usage or cost in the reply**, and the shape of a safety refusal is not documented, so the adapter
  reads refusal words from whatever comes back. Every output carries a SynthID watermark; C2PA not stated.

**Gemini API for text — the writing port (`WRITING_GEMINI_API_KEY`, falling back to `IMAGE_GEN_GEMINI_API_KEY`).**
Checked 2026-12-15 for ai-listing-assist trd D3, with a free-tier key and synthetic test data only (the free tier may
train on what it receives). `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`,
`x-goog-api-key`. The key cannot be a proxy-injected network secret, because the header is not one the proxy fills.
- **Measured:**
  - `models/gemini-3.8-flash` exists (output limit 65,536 tokens, thinking on).
  - A 1,200-pixel JPEG costs **529 tokens at medium** media resolution (`countTokens`). Google's default
    resolution costs 1,089 tokens.
  - Medium resolution is accepted both as `generationConfig.mediaResolution: "MEDIA_RESOLUTION_MEDIUM"` and per
    part as `mediaResolution: {level: …}` beside `inlineData`, in v1beta and v1alpha. The adapter uses the
    generation-config form.
  - `thinkingConfig.thinkingLevel` validates `minimal` and `low`, and rejects a made-up value with 400. **At
    generation, `minimal` is refused for gemini-3.8-flash** with 400 "Thinking level MINIMAL is not supported
    for this model", so `low` is the lowest level and the one the adapter sends.
  - An empty account answers 402 "Your prepayment credits are depleted". That was the previous key, whose project
    had billing on and no credit.
- **Flash on the free tier was overloaded, 2026-12-15 and 16.** Nearly every `generateContent` call to
  gemini-3.8-flash answered **503 "This model is currently experiencing high demand"**, even a two-word text call.
  A few calls were accepted but answered only after minutes, far past the 10-second limit (trd D8); the usage page
  shows them billed. A 503 is availability to the adapter.
- **The free tier allows 20 `generateContent` requests a day per project per model, and refused calls count.** The
  21st answered 429 `RESOURCE_EXHAUSTED`, quota id `GenerateRequestsPerDayPerProjectPerModel-FreeTier`, "retry in
  20h". A 429 is also availability. Each model has its own allowance.
- **Settled by live replies from gemini-3.5-flash-lite, 2026-12-16** (same API; 2.2–3.6 s each; one 503 first):
  - `responseJsonSchema` accepts Zod 4's output as it is, `additionalProperties: false` and `$schema` included
    (the adapter drops `$schema` anyway). `responseMimeType: application/json` returns the JSON as one text part,
    which may carry a `thoughtSignature` beside `text`.
  - Usage arrives as `usageMetadata.promptTokenCount`, `candidatesTokenCount` and `totalTokenCount`, with
    `promptTokensDetails` by modality and `serviceTier: "standard"`. `thoughtsTokenCount` is absent when the model
    did not think, and the adapter reads that as 0.
  - Four 1,200-pixel photos at medium resolution: 2,116 input tokens (529 each). A product's real four photos plus
    prompt v1 with ten categories: 2,509 in, 128 out, no thinking. At the 2027 rates that is ≈₹0.10 on Flash-Lite
    and ≈₹0.45 on Flash for the same tokens, plus any thinking.
- **Still unsettled: whether `maxOutputTokens` caps Flash's thinking.** Flash-Lite did not think, so it could not
  show it. The reservation assumes the cap holds. A call priced above its reservation logs an error, and spend sums
  count the settled cost. Settle it on the first Flash reply that reports `thoughtsTokenCount`.
- **Prices** are `writing/registry.ts`'s dated rows, from aistudio.google.com/docs/pricing (read 2026-12-15).
  Paid tier: $0.75 in and $3.75 out per million tokens until 2026-12-31, then $1.50 and $7.50 from 2027-01-01. The
  page gives dates, not times. Output includes thinking.
  - Rate limits are per project. Free-tier numbers appear only in AI Studio.
  - "Used to improve our products", pricing page read 2026-12-23: for `gemini-3.8-flash` and `gemini-3.5-flash-lite`
    (the two models in `writing/registry.ts`) every tier (Standard, Batch, Flex, Priority) shows free tier Yes, paid
    tier No; Flex is not available on the free tier. A few OTHER models show Yes on the paid tier under a
    "contributor tier" programme: check before changing `WRITING_MODEL_*`.
  - Terms (aistudio.google.com/docs/terms, additional terms effective 2026-03-23, read 2026-12-23): access is a "Paid
    Service" only through a Cloud project with an active billing account. Paid: prompts and responses are not used to
    improve products, are processed under the Data Processing Addendum, and are logged for a limited time to detect
    Prohibited Use violations and for legal disclosures, possibly stored in any country Google operates. Unpaid:
    content is used to improve products and human reviewers may read it.
  - Production needs a paid key (R15): the policies page's no-training claim is true only for it. The free key must never serve real shops.

**Spoken notes: Gemini audio input and the private R2 bucket (voice-input).**
- **Audio price, from Google's pricing page and audio guide (read 2026-12-13/14, not measured):** no separate audio row for
  `gemini-3.8-flash`; audio bills at the input rate, 32 tokens a second, so a two-minute note is about 3,840 tokens and, with
  a 600-token prompt and 2,048 output tokens, at most about ₹1.9 at 2027 prices. U1's reservation is exactly this
  (`worstNotePaise`, `content/voice/voice.service.ts`), priced from the registry's dated rows.
- **Accepted types per the audio guide:** `audio/webm`, `audio/ogg`, `audio/m4a`; an MP4 note is declared `audio/m4a` (U2).
- **NOT YET CONFIRMED LIVE (owner-run, no key or recording was available to the build):** one Gujarati WebM and one Hinglish
  MP4 through the real model, with `usageMetadata.promptTokensDetails` for the AUDIO modality read per second. Record the
  measured tokens a second here before the price rule is trusted; the reservation's 32 is Google's documented figure.
- **R2:** a signed PUT cannot fix a size (no `Content-Length` signing, no POST policy), so `uploaded` reads the object's HEAD
  and refuses past 3 MB. The voice bucket is separate (`VOICE_R2_*`), private, with a one-day lifecycle rule on `voice/`.

**Videos read for a suggestion: multipart upload to the private R2 bucket (video-input U1).**
- **Multipart, from the S3 API R2 implements** (developers.cloudflare.com/r2/api/s3/api): `CreateMultipartUpload` (`POST ?uploads`), `UploadPart`
  (`PUT ?partNumber=&uploadId=`, query-signed for 10 minutes), `ListParts` (`GET ?uploadId=`), `CompleteMultipartUpload` and
  `AbortMultipartUpload`. Every part but the last must be the same size, so the device sends 8 MB parts and the 200 MB limit is 25 parts.
- **NOT YET CONFIRMED LIVE (owner-run, no key or bucket was available to the build):** one real upload in parts of 8 MB through the
  signed links, an interrupted one resumed from `ListParts`, `CompleteMultipartUpload` accepting the ETags as `ListParts` returned them, an
  upload aborted by the bucket's one-day rule answering `NoSuchUpload` (read as `UploadGone`), and the four lifecycle rules of
  docs/OPERATIONS.md. Every store call in tests is a `fetch` stub: they prove the request's shape and how each answer is read, not R2.
- **The reservation's price is the TRD's first check, not measured** (read 2026-12-14, ai.google.dev/gemini-api/docs/media-resolution):
  70 tokens a frame at one frame a second and 32 a second of audio for 90 seconds, six photos, a 1,000-token prompt and 4,096 tokens out,
  the Flex call and the one standard call after it (about ₹6.6 at 2027 prices and ₹86). U2's live call confirms the counts.

**Reading a video: `VIDEO_READ` through the writing port (video-input U2).**
- **One inline call, no file store.** ffmpeg makes a 480p MP4 at about 600 kbit/s with mono sound (`server/content/video/video-ffmpeg.ts`),
  sent as `inlineData` before the draft's photos (at most six), low media resolution, `service_tier: flex`; a call Flex does not answer is
  made once more at the standard tier under its own key and ledger row (the read then holds that row). Frames are cut from the
  original, at most 2,000 pixels on the long side. Both ffmpeg steps run under the shared per-worker lock.
- **The read's key is made of the read id and object key**, not the video, so the row `create` reserved is the one the job settles and a
  redelivery replays it; the job never asks the spend guard again.
- **NOT YET CONFIRMED LIVE (owner-run, no key was available to the build):** one 40-second Hinglish video turning a kurta round through
  the real model at Flex, with `usageMetadata.promptTokensDetails` read for the VIDEO and AUDIO modalities per second, the 20 MB inline
  limit honoured by a 90-second reading copy, `MEDIA_RESOLUTION_LOW` accepted with inline video, and Flex's `service_tier` accepted with
  it. Record the measured tokens a second here before the price rule is trusted; the reservation's 70 and 32 are Google's documented
  figures. Every model call in tests is a `fetch` stub and ffmpeg is the real binary on a generated clip: they prove the request's shape,
  the parsing and the money, not the model's reading.

**fal (the current scene painter, `IMAGE_MODEL_*`).** `POST {endpoint}/fal-ai/bria/product-shot`,
`Authorization: Key …`. It takes a data URL and answers with an image URL. List prices, unverified since the
spike: Bria product-shot ≈$0.04, Nano Banana Pro $0.15, Nano Banana 2 $0.08, Seedream 5 Pro $0.0675
(≤1536²), Seedream 5 Lite $0.035, FLUX.2 [pro] edit $0.03/MP.

**Fidelity is the risk, not price.** In Photoroom's July 2026 benchmark (850 products, on-model, vendor-run, so
indicative only) no model kept every product detail more than 29% of the time. The failures were logos and
text, missing elements, pattern and colour. A generated image needs our own checks around it.

## YouTube (product video)

Embedding only — nothing is uploaded and no video file is ever served by us ([ADR-0017](adr/0017-video-is-embedded-not-hosted.md)).

- **No OAuth and no API key are needed to embed.** An embed is an iframe against a video id. Credentials would only be required to upload on someone's behalf or read private metadata, and we do neither.
- **The uploader can disable embedding, and there is no way to detect that before rendering.** The link stays valid, the poster still loads, and the iframe shows YouTube's own error. This is why the unavailable state is a rendering concern rather than a validation rule.
- **A video we do not own can be deleted, made private, or age-restricted at any moment.** A failed poster is the only signal available cheaply, so it is what drives the unavailable state.
- **A monetised third-party video runs its owner's advertising inside our page.** Accepted knowingly; see the ADR's consequences.
- **`maxresdefault.jpg` 404s for any video never published above 720p.** `hqdefault.jpg` always exists, so that is the poster size used. Both live on `i.ytimg.com`, which must be listed in `next.config.ts` under `images.remotePatterns` or `next/image` refuses to render them.
- **oEmbed (`https://www.youtube.com/oembed?url=...&format=json`) needs no key** and 404s for a video that does not exist or is private. Available for save-time validation; not currently called — the boundary only parses the link shape.
- **Embeds use `youtube-nocookie.com`**, and the player is mounted on a tap rather than on load.

## Google OAuth

- **The redirect URI must match exactly**, including scheme, host, port, and path: `<NEXTAUTH_URL>/api/auth/callback/google`. A mismatch fails at Google with a message that does not name the expected value.
- **A separate redirect URI is needed per environment.** Local, preview, and production are three entries.
- **NextAuth v4 does not link a Google login to an existing email-matched account by default** under a JWT session strategy — the adapter's linking behaviour does not apply. `src/lib/auth-config.ts` does it explicitly in its `signIn` callback. This is the least obvious behaviour in our auth setup and the easiest to break by "simplifying" that callback.
- **NextAuth v4's default session token is an encrypted JWE**, not a signed HS256 JWT. Anything asserting otherwise is wrong.

## Prisma Postgres (database)

The hosted database at `db.prisma.io`. Checked against Prisma's docs 2026-09-25 for [ADR-0038](adr/0038-background-work-runs-on-an-owned-worker-against-a-postgres-job-queue.md).

- **Every query is a billed operation, and the allowance is a hard stop on the Free plan.** A read, a write, a joined query and a cached read each count once. Free includes 200k a month (raised from 100k at some point after 2026-08-21, when this store exhausted it and production was blocked until the month rolled over); Starter is $10 for 1M. Anything that asks the database on a timer — a poller, a heartbeat, a health monitor — is spending this allowance around the clock, so timers are set against it, never left at a library's default.
- **Two connection strings, two behaviours.** The direct host is plain PostgreSQL 17 over TLS. The pooled host is a PgBouncer in transaction mode with a ten-minute query timeout and no session state, so `LISTEN`/`NOTIFY`, advisory locks and anything else session-bound need the direct string.
- **Direct connections are scarce.** Free and Starter allow 10 direct connections, of which 5 are reserved for the platform, leaving 5 for everything of ours combined — the site's functions and any worker. Pro allows 50. A library that defaults its pool to 10 will exhaust this on its own; size pools explicitly.
- **Pooled limits are stated inconsistently** — the docs page and the pricing page disagree by an order of magnitude — so treat the lower figure as the one to design for until Prisma resolves it.
- **Idle pooled connections are closed after sixty minutes.** Whether the same applies to direct connections is not stated; a long-lived listener should expect to reconnect.
- **Extensions are enabled with `CREATE EXTENSION` in a migration**, from a fixed list of about fifty (`pgcrypto`, `pg_trgm`, `vector`, `citext` among them). Whether the provisioned role may `CREATE SCHEMA` is not documented and must be tested before a second schema is relied upon.

## Prisma 7

- **The seed command lives in `prisma.config.ts`** (`migrations.seed`), not in `package.json`'s `prisma.seed` key as in earlier versions. A missing `package.json` key does not mean seeding is unconfigured.
- **A driver adapter is required.** Constructing `new PrismaClient()` with no adapter and no datasource `url` throws. Any standalone script must build the client the way `server/shared/prisma.ts` does.
- **Default transaction isolation is READ COMMITTED with no row locking**, so a read followed by a write inside `$transaction` does not prevent concurrent callers from both passing the read ([ADR-0007](adr/0007-conditional-stock-decrement.md)).
- **`contains` compiles to `LIKE '%term%'`.** A leading wildcard cannot use a btree index, so no amount of indexing makes the current product search fast — it needs `pg_trgm` or a `tsvector` column.
- **A column-to-column comparison** (for example `stock <= lowStockThreshold`) is not expressible in the Prisma query API and needs raw SQL.
