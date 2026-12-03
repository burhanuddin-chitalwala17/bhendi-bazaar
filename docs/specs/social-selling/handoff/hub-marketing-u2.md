# hub-marketing unit 2 — unsubscribe headers, page, undo

- **Status:** done
- **Commit:** `hub-marketing unit 2: one-tap unsubscribe and undo` (this commit)
- **Feature path:** `notification-hub/hub-marketing`. Last unit of the subfeature: closing (spec Implemented) is the owner's.
- **Decisions:** Q1 implemented; Q4 added and implemented (Undo only while the latest email change is the link's
  stop, within 30 days; the link never expires; mailto goes to the support inbox; GET on the one-click URL redirects).

## What changed
- `server/notifications/unsubscribe-token.ts` (new): HMAC-signed `{ sender, contactId, channel: EMAIL, issuedAt }`,
  purpose-bound key from `NEXTAUTH_SECRET`, constant-time compare.
- `server/notifications/unsubscribe.service.ts` (new): `linksFor` (page URL + RFC 8058 headers), `stop`, `undo`,
  `undone`, `viewOf` (shop name and logo through catalog's `shopDetailsService`, falling back to the org summary).
- `marketing-plugs.ts`: `sendMarketingEmail` sends the headers and appends the footer (`withUnsubscribeFooter`).
- `email.service.ts` / `types.ts`: `SendEmailOptions.headers`, passed to Resend.
- Routes: `POST|GET /api/unsubscribe/[token]`, `POST /api/unsubscribe-undo/[token]` (303 to the undone page; outside the origin-check exemption).
- Pages: `/unsubscribe/[token]` (records the stop on open), `/unsubscribe/[token]/undone`; component
  `src/components/notifications/unsubscribe-notice.tsx`; DAL `unsubscribe.dal.ts`; `ROUTES.unsubscribe*`.
- Registries: rate-limit (three exempt lines), `ORIGIN_CHECK_EXEMPT` (`/api/unsubscribe/`), `EXTERNALLY_CALLED`.
- Copy: `NOTIFICATIONS_COPY.unsubscribe`. Docs: contracts/notifications.md, notifications CLAUDE.md, decisions.md.

## Seams for the next units
- **demand-alerts U2:** a marketing render may now ship: every marketing email gets the unsubscribe headers and
  footer from the hub; a render returns its own `html` only, without a footer.
- A stop from the link is a consent event, source `EMAIL_LINK`, evidence `{ issuedAt, via: page|one-click }`; an
  undo is OPT_IN with `{ undo: true }`.

## Surprises
- Server-to-server POSTs carry no `Origin`, so the middleware refused them; the one-click path had to join
  `ORIGIN_CHECK_EXEMPT`. Meta's deauthorize and data-deletion callbacks are not on that list either: worth checking.
- Opening the page is itself the stop (TRD D3), so a mail scanner that prefetches links unsubscribes the buyer;
  Undo is the remedy the ux gives.

## How to verify
`npx vitest run tests/unit/unsubscribe-token.test.ts` (3), `npx vitest run tests/integration/hub-marketing.test.ts`
(16, six new under "unsubscribe"), then `npm run gate`.
