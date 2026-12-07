/** One new job wakes one worker loop, not all (worker-foundation trd.md D3); fails too if pg-boss moves what that relies on. */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Manager from "pg-boss/dist/manager.js";
import { isLastTry, startWorkLoops, wakeOneLoopPerJob } from "@server/shared/jobs/jobs.work";
import { DUE_GRACE_MS, DUE_HORIZON_MS, duePayload, dueTimers, parseDue } from "@server/shared/jobs/jobs.due";

const PG_BOSS = resolve(__dirname, "../../node_modules/pg-boss/dist");
const busy = () => ((globalThis as unknown as Record<symbol, Set<string>>)[Symbol.for("bhendi-bazaar.jobs-busy")] ??= new Set());
const notifyQueue = (workers: Array<{ id: string; name: string; notify: () => void }>, payload = "jobs") =>
  (Manager.prototype as unknown as { notifyQueue(this: unknown, name: string): void }).notifyQueue.call(
    { workers: new Map(workers.map((w) => [w.id, w])) },
    payload,
  );

describe("pg-boss still has the shape the wake rule relies on", () => {
  it("the listener wakes a queue through notifyQueue, and workers live in a map with name, id and notify", () => {
    expect(readFileSync(resolve(PG_BOSS, "notifier.js"), "utf8")).toMatch(/this\.#manager\.notifyQueue\(payload\)/);
    const manager = readFileSync(resolve(PG_BOSS, "manager.js"), "utf8");
    expect(manager).toMatch(/notifyQueue\(name\) \{/);
    expect(manager).toMatch(/this\.workers\.set\(/);
    const worker = readFileSync(resolve(PG_BOSS, "worker.js"), "utf8");
    expect(worker).toMatch(/\bnotify\(\) \{/);
  });
});

describe("wake rule", () => {
  const loops = (names: string[]) => names.map((name, i) => ({ id: `w${i}`, name, notify: vi.fn() }));

  it("wakes one loop on the queue, not every one, and an idle one before a busy one", () => {
    wakeOneLoopPerJob();
    const workers = loops(["jobs", "jobs", "jobs", "jobs", "other"]);
    busy().add("w0");
    try {
      notifyQueue(workers);
    } finally {
      busy().delete("w0");
    }
    expect(workers.filter((w) => w.notify.mock.calls.length > 0).map((w) => w.id)).toEqual(["w1"]);
  });

  it("with every loop busy, still wakes one, which looks again when its job ends", () => {
    wakeOneLoopPerJob();
    const workers = loops(["jobs", "jobs"]);
    workers.forEach((w) => busy().add(w.id));
    try {
      notifyQueue(workers);
    } finally {
      workers.forEach((w) => busy().delete(w.id));
    }
    expect(workers.filter((w) => w.notify.mock.calls.length > 0)).toHaveLength(1);
  });

  it("a loop that takes a job wakes one idle sibling, so a burst still spreads", async () => {
    const handlers: Array<(jobs: Array<{ id: string; data: unknown }>) => Promise<void>> = [];
    const notifyWorker = vi.fn();
    const boss = {
      work: vi.fn(async (_q: string, _o: unknown, handler: (typeof handlers)[number]) => {
        handlers.push(handler);
        return `loop-${handlers.length - 1}`;
      }),
      notifyWorker,
    };
    let release!: () => void;
    const running = new Promise<void>((r) => (release = r));
    await startWorkLoops(boss as never, "jobs", async () => running, 4);

    const first = handlers[0]([{ id: "a", data: {} }]);
    expect(notifyWorker.mock.calls.map((c) => c[0])).toEqual(["loop-1"]);
    release();
    await first;
    expect(notifyWorker.mock.calls.at(-1)?.[0]).toBe("loop-0"); // and looks again itself once done
  });

  it("a job that throws leaves its loop idle again", async () => {
    const handlers: Array<(jobs: Array<{ id: string; data: unknown }>) => Promise<void>> = [];
    await startWorkLoops({ work: async (_q: string, _o: unknown, h: (typeof handlers)[number]) => (handlers.push(h), `t${handlers.length}`), notifyWorker: vi.fn() } as never, "jobs", async () => {
      throw new Error("handler failed");
    }, 2);
    await expect(handlers[0]([{ id: "a", data: {} }])).rejects.toThrow("handler failed");
    expect(busy().has("t1")).toBe(false);
  });

  it("an empty fetch wakes no one", async () => {
    const handlers: Array<(jobs: unknown[]) => Promise<void>> = [];
    const notifyWorker = vi.fn();
    await startWorkLoops({ work: async (_q: string, _o: unknown, h: (typeof handlers)[number]) => (handlers.push(h), `l${handlers.length}`), notifyWorker } as never, "jobs", async () => {}, 4);
    await handlers[0]([]);
    expect(notifyWorker).not.toHaveBeenCalled();
  });
});

describe("a handler knows its last try (whatsapp-catalogue-import Q14)", () => {
  it("loops ask pg-boss for retry counts, and the try at the limit is the last", async () => {
    const work = vi.fn(async () => "w");
    await startWorkLoops({ work, notifyWorker: vi.fn() } as never, "jobs", async () => {}, 1);
    expect(work.mock.calls[0]).toEqual(expect.arrayContaining([expect.objectContaining({ includeMetadata: true })]));
    // pg-boss fails a job for good when a throw finds retry_count >= retry_limit (plans.js failJobsBody).
    const plans = readFileSync(resolve(PG_BOSS, "plans.js"), "utf8");
    expect(plans).toMatch(/WHEN retry_count < retry_limit THEN '\$\{JOB_STATES\.retry\}'/);
    // ...and counts the try at fetch, so the handler already sees this try's count.
    expect(plans).toMatch(/retry_count = CASE WHEN started_on IS NOT NULL THEN retry_count \+ 1 ELSE retry_count END/);
    expect(isLastTry({ retryCount: 7, retryLimit: 8 })).toBe(false);
    expect(isLastTry({ retryCount: 8, retryLimit: 8 })).toBe(true);
    expect(isLastTry({ retryCount: 0, retryLimit: 0 })).toBe(true);
    expect(isLastTry({})).toBe(false);
  });
});

describe("a delayed job wakes the worker when it falls due, not at the backstop poll", () => {
  const loops = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `d${i}`, name: "jobs", notify: vi.fn() }));
  const woken = (workers: ReturnType<typeof loops>) => workers.filter((w) => w.notify.mock.calls.length > 0).length;

  it("the notice round-trips, and a plain queue name is not one", () => {
    expect(parseDue(duePayload("jobs", new Date(1_700_000_000_000)))).toEqual({ queue: "jobs", at: 1_700_000_000_000 });
    expect(parseDue("jobs")).toBeNull();
    expect(parseDue("jobs#due#soon")).toBeNull();
    expect(parseDue("jobs@1700000000000")).toBeNull();
  });

  it("a due notice wakes one of the queue's loops at its time and none before", async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    try {
      const notifyWorker = vi.fn();
      let n = 0;
      await startWorkLoops({ work: async () => `due-${n++}`, notifyWorker } as never, "jobs", async () => {}, 3);
      const workers = loops(3);
      notifyQueue(workers, duePayload("jobs", new Date(1_000_000 + 30_000)));
      expect(woken(workers)).toBe(0); // not pg-boss's wake-now
      vi.advanceTimersByTime(30_000 + DUE_GRACE_MS - 1);
      expect(notifyWorker).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(notifyWorker.mock.calls).toEqual([["due-0"]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("many due in the same second arm one timer; one past the horizon arms none", () => {
    vi.useFakeTimers({ now: 5_000_000 });
    try {
      const wake = vi.fn();
      const timers = dueTimers(wake);
      for (let i = 0; i < 40; i++) timers.arm("jobs", 5_000_000 + 30_001 + (i % 2) * 998);
      timers.arm("jobs", 5_000_000 + DUE_HORIZON_MS + 1);
      expect(timers.size).toBe(1);
      vi.runAllTimers();
      expect(wake).toHaveBeenCalledTimes(1);
      expect(timers.size).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a notice for a time already past wakes at once", () => {
    vi.useFakeTimers({ now: 9_000_000 });
    try {
      const wake = vi.fn();
      dueTimers(wake).arm("jobs", 9_000_000 - 60_000);
      vi.advanceTimersByTime(0);
      expect(wake).toHaveBeenCalledWith("jobs");
    } finally {
      vi.useRealTimers();
    }
  });
});
