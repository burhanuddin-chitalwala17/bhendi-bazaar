# ADR-0085: Nobody coordinates a build: each unit hands off to the next

- **Date:** 2026-11-29
- **Status:** Accepted. Amends [ADR-0080](0080-planning-and-building-never-share-a-session.md) D3 (who starts a unit)

## Context

The first feature built under ADR-0080 (media-library photos, 2026-11-24) cost about $28 for two of seven units. The
planning session stayed on as a coordinator with check-ins every forty minutes, each re-reading its 370k-token
context, one of them $2.36 after an idle gap. Each unit session began at 84k tokens before doing anything, then spent
about ten steps on setup every container needed (`npm ci`, full history, Postgres, migrations), around twenty-five
on searching for files the TRD already named, and several on a test that failed only because the container exports
a real app URL. Mid-unit WIP commits and handoff edits added a full-context request each.

## Decision

1. Nobody coordinates. The planning session writes `handoff/<feature>.md` — per Delivery unit: the `/bb-build`
   prompt, `after U<k>` or `independent`, and the files it touches — starts the first unit of each chain (or the
   owner does), and stops. It never schedules check-ins, polls or relays.
2. A build session starts the next unit in its chain itself, then stops without watching it. The last unit of a
   chain merges the chain into the feature branch at its own commit, runs `npm run gate`, and pushes.
3. A unit writes `handoff/<feature>-u<n>.md` once, at its end: files changed, seams the next unit builds on,
   surprises, how to verify. No WIP commits or handoff edits mid-unit unless it must stop before it is done.
4. A build session reads the handoffs and opens the files they name before searching.
5. Containers start ready: the repository's environment runs `scripts/cloud-setup.sh`, and `npm run gate` fetches
   full history itself when the checkout is shallow.
6. The test suite pins the app's origin instead of defaulting it, so a machine's exported URL cannot fail a test.

## Alternatives

- **Keep a coordinator, as a small fresh session.** Rejected: it still polls, and every poll is a turn; the chain
  needs no one to notice that a unit finished.
- **Owner starts every unit by hand.** Kept as an option, not the rule: it costs nothing but needs the owner at the
  moment each unit ends.
- **Drop the handoff files.** Rejected: one read of a 40-line handoff replaces searches that cost a full-context
  request each; the waste was in writing them repeatedly, not in having them.

## Consequences

- ✅ No session holds the planning context once building starts; a unit starts small and goes straight to its files.
- ✅ Setup costs no session steps, and the origin-sensitive test no longer needs a workaround.
- ⚠️ Progress is read from the session list and the branches, not from a coordinator's report.
- ⚠️ A chain stops if one unit stops; its handoff says where, and the owner restarts it from that line.
