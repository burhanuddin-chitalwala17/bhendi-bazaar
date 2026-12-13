# Decisions — worker-foundation

- **Verified:** 2026-12-06

> Replace a Q in place until it is implemented (end its why with "was: …"); supersede only implemented ones ([ADR-0062](../../adr/0062-a-decision-is-replaced-until-it-is-implemented-and-superseded-after.md)).
> Owner decides money, policy, irreversible data, external commitments, taste.
> Claude decides the rest, marked `Claude · reversible`. Other documents cite Q ids.
> Decisions made while the TRD was live are in it: `git show 431ed6e7:docs/specs/worker-foundation/trd.md`.

| Q | Question | Answer | Decided by | Date | Why | State |
|---|---|---|---|---|---|---|
| Q1 | How does a job queued for later wake the worker at its time? (relaxes TRD D3's "delayed jobs wait for the backstop poll") | Queuing a job with a start time also sends `<queue>#due#<epoch ms>` on pg-boss's own notify channel, in the caller's transaction (`announceDue`, `jobs.enqueue.ts`). The worker's patched `notifyQueue` reads it and sets one timer per queue and second, firing 3 s after that second ends, which wakes one idle loop (`jobs.due.ts`, `jobs.work.ts`). At start the worker arms every due time within a day with one query (`armPendingDue`), which also covers retries, whose delay never sent a notice. Due times over a day ahead are left to the poll. Cost: one statement per delayed enqueue, and one fetch per due second; an idle worker pays nothing more. Relies on two pg-boss internals that `tests/unit/jobs-wake.test.ts` and `tests/integration/jobs-due-notice.test.ts` pin: the channel expression `notifyChannelSql`, and the listener passing the raw payload to `notifyQueue` | Claude · reversible | 2026-12-06 | pg-boss notifies only for a job due now, so a 30-second auto-reply greeting reached the buyer after up to 5 minutes. Rejected: a shorter backstop poll (four loops at 30 s is 11,520 billed fetches a day, against an idle ceiling of 1,500, ADR-0038 D8). Still late by up to the poll: a worker clock more than 3 s ahead of the database's, and a due time queued while the listener was reconnecting. So the worst cases in whatsapp-catalogue Q18 and inbox-core Q22 still hold, and both keep their in-handler waits | implemented |
