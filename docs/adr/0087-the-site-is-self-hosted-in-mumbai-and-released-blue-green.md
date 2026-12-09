# ADR-0087: The site is self-hosted in Mumbai and released blue-green

- **Date:** 2026-12-08
- **Status:** Accepted. Amends [ADR-0014](0014-deploys-run-their-own-migrations.md) (where migrations run)

## Context

On 2026-12-07 the Vercel team used its 4 hours of Hobby Active CPU and was due to be paused on 2026-12-08. A cold
start costs about 2.5 s of CPU (0.9 s boot, 1.6 s first page) against 20–36 ms for a warm render, and some 188
deploys a month across `main` and `develop` each start cold. Pro is $20 a month plus $0.128 per CPU-hour beyond its
credit, and the commercial-use question of [ADR-0037](0037-the-host-is-a-deployment-fact-not-an-architectural-input.md)
was still open.

The worker's machine already exists: an Oracle Always Free A1 in Mumbai (2 OCPU, 12 GB, arm64), on a Pay As You Go
account. A load test of the production build on one core served about 40 product pages a second with no errors at 50
concurrent connections, using under 800 MB. ADR-0037 made the move a configuration change.

A restart of a single container is 5–15 s of 502s, and a shopper mid-checkout during a deploy is the failure the
owner named as unacceptable.

## Decision

1. **The site runs as a container on the worker's machine** (`infra/web/`), built natively for arm64 by CI with
   Next's standalone output. **Cloudflare Tunnel is the only way in**: no inbound port, and `cf-connecting-ip` is the
   trusted client address.
2. **The `deploy` job applies migrations** from the runner before any release, replacing `vercel.json`'s build
   command. The rule of ADR-0014 is unchanged; only the place it runs moves.
3. **A release is blue-green** (`infra/web/deploy.sh`). Two slots (3010, 3011) sit behind a Caddy proxy on 3000.
   The new image starts in the idle slot; traffic moves only once its `/api/health` answers, by a graceful reload;
   the old slot stops after a drain. A release that never becomes healthy is removed, and the live slot never stopped.
4. **Every release's static files are served for 14 days**, so a page opened before a release can still load its
   code; Next itself turns a navigation across builds into a full page load.
5. **One serving instance per environment.** The read cache of
   [ADR-0065](0065-storefront-reads-are-shared-across-requests-and-cleared-by-the-tables-a-write-touches.md) is per
   process; two instances run only for the seconds of a switch, and the old one takes no new requests.
6. **Staging runs only while somebody tests**, started and stopped with the staging worker, on its own port and
   database, never indexed.
7. **Mumbai is the default region** for anything the site calls on every request. Where a provider has no Mumbai
   region, the nearest one is recorded in [OPERATIONS.md](../OPERATIONS.md) (Infrastructure) with the reason.

## Alternatives

- **Vercel Pro.** Rejected for now: about $30 a month at current traffic and rising with deploys, and it leaves
  cold starts in place. ADR-0037 keeps it a redeploy away.
- **Another serverless host** (Cloudflare Workers through OpenNext, Netlify). Rejected: the same cold-start and
  metering shape, and the Prisma driver and `sharp` need work on Workers.
- **A paid VPS** (about $22 a month for 2 vCPU / 4 GB in Mumbai). Kept as the fallback if Oracle reclaims or
  removes the free shape; the container moves unchanged.
- **Restart in place, accepting a few seconds of 502s.** Rejected: a payment can be in flight in those seconds.
- **Two instances always, load-balanced.** Rejected: they would not share revalidations (ADR-0065), and serve stale
  prices and stock.

## Consequences

- ✅ No compute bill and no cold starts; a release costs a shopper nothing.
- ✅ Site and worker share a region with each other, and with Razorpay and Shiprocket.
- ⚠️ One machine is a single point of failure: no automatic failover, and patching, monitoring and disk are ours
  (OPERATIONS.md, Deploy and Worker). Rebuilding is provisioning plus one pipeline run.
- ⚠️ A migration must suit both the old and the new build for the seconds of a switch: add first, remove later.
- ⚠️ The database is in Singapore, because Prisma Postgres offers no Mumbai region: about 30–60 ms per query round
  trip, which the read cache absorbs on storefront pages.
