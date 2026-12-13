import type { PgBoss } from "pg-boss";
import Manager from "pg-boss/dist/manager.js";
import { JOBS_GROUP_CONCURRENCY, JOBS_INTERVALS, JOBS_LOCAL_CONCURRENCY, JOBS_SCHEMA } from "./jobs.config";
import { dueTimers, parseDue } from "./jobs.due";

/** The few pg-boss internals the wake rule needs; `tests/unit/jobs-wake.test.ts` fails if an upgrade moves them. */
interface InternalWorker {
  id: string;
  name: string;
  notify(): void;
}
interface InternalManager {
  workers: Map<string, InternalWorker>;
  notifyQueue(name: string): void;
}

/** Which of the worker's own loops are running a job right now, by pg-boss worker id. */
const KEY = Symbol.for("bhendi-bazaar.jobs-busy");
const registry = globalThis as unknown as { [KEY]?: Set<string> };
const busy = (): Set<string> => (registry[KEY] ??= new Set());

/**
 * One new job wakes one loop, not all of them (worker-foundation trd.md D3). pg-boss's
 * listener wakes every loop on the queue, so each job cost an empty fetch per idle loop: a billed
 * statement apiece. Picks an idle loop; with none idle, one busy loop, which fetches when it finishes.
 */
export function wakeOneLoopPerJob(): void {
  const proto = Manager.prototype as unknown as InternalManager & { __wakeOne?: true };
  if (proto.__wakeOne) return;
  proto.__wakeOne = true;
  // A delayed job's notice names when it falls due (`announceDue`); a plain one names a queue to wake now.
  proto.notifyQueue = function (this: InternalManager, payload: string) {
    const due = parseDue(payload);
    if (due) return dueTimersOf().arm(due.queue, due.at);
    const loops = [...this.workers.values()].filter((w) => w.name === payload);
    (loops.find((w) => !busy().has(w.id)) ?? loops[0])?.notify();
  };
}

/** Each queue's way to wake one of its loops, which the due timers call when a delayed job falls due. */
const wakers = new Map<string, () => void>();
const TIMERS = Symbol.for("bhendi-bazaar.jobs-due-timers");
const dueTimersOf = (): ReturnType<typeof dueTimers> =>
  ((registry as unknown as Record<symbol, ReturnType<typeof dueTimers>>)[TIMERS] ??= dueTimers((queue) => wakers.get(queue)?.()));

/**
 * A worker that restarts has no timers for what was queued before it (a deploy restarts it), and a
 * retry's delay never sent a notice: one query at start arms them all, so neither waits for the poll.
 */
export async function armPendingDue(boss: Pick<PgBoss, "getDb">, queue: string): Promise<number> {
  const { rows } = await boss.getDb().executeSql(
    `SELECT DISTINCT (extract(epoch FROM start_after) * 1000)::bigint AS at FROM ${JOBS_SCHEMA}.job
     WHERE name = $1 AND state IN ('created', 'retry') AND start_after > now() AND start_after < now() + interval '1 day'
     LIMIT 1000`,
    [queue],
  );
  for (const row of rows as Array<{ at: string | number }>) dueTimersOf().arm(queue, Number(row.at));
  return rows.length;
}

/** pg-boss counts a try when it hands the job over, so at the limit a throw fails the job for good. */
export function isLastTry(job: { retryCount?: number; retryLimit?: number }): boolean {
  return job.retryCount !== undefined && job.retryLimit !== undefined && job.retryCount >= job.retryLimit;
}

/**
 * The worker's fetch loops: one per slot, each fetching again at once after it ran a job. pg-boss
 * otherwise waits out its poll after every fetch, and a burst enqueued in one transaction wakes it
 * only once, so 43 stock sends drained four every five minutes. A loop that takes a job wakes one
 * idle sibling, so a burst still spreads across every slot while a lone job wakes no one else.
 */
export async function startWorkLoops(
  boss: Pick<PgBoss, "work" | "notifyWorker">,
  queue: string,
  handle: (job: { id: string; data: unknown; retryCount?: number; retryLimit?: number }) => Promise<void>,
  slots = JOBS_LOCAL_CONCURRENCY,
): Promise<string[]> {
  wakeOneLoopPerJob();
  const ids: string[] = [];
  const wakeIdleSibling = (self: string) => {
    const sibling = ids.find((id) => id !== self && !busy().has(id));
    if (sibling) boss.notifyWorker(sibling);
  };
  for (let slot = 0; slot < slots; slot++) {
    let workerId = "";
    workerId = await boss.work(
      queue,
      {
        localConcurrency: 1,
        // retryCount and retryLimit, so a handler knows its last try.
        includeMetadata: true,
        groupConcurrency: JOBS_GROUP_CONCURRENCY,
        pollingIntervalSeconds: JOBS_INTERVALS.pollingIntervalSeconds,
        notifyPollingIntervalSeconds: JOBS_INTERVALS.notifyPollingIntervalSeconds,
      },
      // batchSize is 1, so this is one job, but pg-boss hands an array.
      async (jobs) => {
        if (jobs.length === 0) return;
        busy().add(workerId);
        wakeIdleSibling(workerId);
        try {
          for (const job of jobs) await handle(job);
        } finally {
          busy().delete(workerId);
        }
        boss.notifyWorker(workerId);
      },
    );
    ids.push(workerId);
  }
  wakers.set(queue, () => {
    const id = ids.find((i) => !busy().has(i)) ?? ids[0];
    if (id) boss.notifyWorker(id);
  });
  return ids;
}
