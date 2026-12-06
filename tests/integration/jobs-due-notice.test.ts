/**
 * A delayed job tells the worker when it falls due, on pg-boss's own channel and only on commit, so
 * a 30-second greeting is not left for the 5-minute backstop poll. Listens as the worker does.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { notifyChannelSql } from "pg-boss/dist/plans.js";
import { isDisposableDb } from "../helpers/test-db";
import { JOBS_QUEUE, JOBS_SCHEMA } from "@server/shared/jobs/jobs.config";
import { parseDue } from "@server/shared/jobs/jobs.due";

describe.skipIf(!isDisposableDb)("a delayed job announces when it falls due (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let jobs: typeof import("@server/shared/jobs/jobs.enqueue");
  let pingJob: typeof import("@server/shared/jobs/ping.job").pingJob;
  const marker = `jobs-due-${Date.now()}`;
  const listener = new Client({ connectionString: process.env.DATABASE_URL });
  const heard: string[] = [];

  const settle = async () => {
    await listener.query("SELECT 1"); // a round trip on the listening connection delivers what is queued for it
    return heard.splice(0);
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    jobs = await import("@server/shared/jobs/jobs.enqueue");
    ({ pingJob } = await import("@server/shared/jobs/ping.job"));
    await listener.connect();
    const [{ channel }] = (await listener.query(`SELECT ${notifyChannelSql(JOBS_SCHEMA)} AS channel`)).rows;
    listener.on("notification", (n) => n.payload && heard.push(n.payload));
    await listener.query(`LISTEN "${channel}"`);
  });

  afterAll(async () => {
    await listener.end();
    await prisma.$executeRawUnsafe(`DELETE FROM ${JOBS_SCHEMA}.job WHERE name = $1 AND data->'payload'->>'note' LIKE $2`, JOBS_QUEUE, `${marker}%`);
  });

  it("a job to run later announces its time once committed", async () => {
    const at = new Date(Date.now() + 30_000);
    await prisma.$transaction((tx) => jobs.enqueue(tx, pingJob, { note: `${marker}-later` }, { startAfter: at }));
    const notices = (await settle()).map(parseDue).filter(Boolean);
    expect(notices).toEqual([{ queue: JOBS_QUEUE, at: at.getTime() }]);
  });

  it("a rolled-back one announces nothing", async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await jobs.enqueue(tx, pingJob, { note: `${marker}-rolled` }, { startAfter: new Date(Date.now() + 30_000) });
        throw new Error("rolled back");
      }),
    ).rejects.toThrow("rolled back");
    expect((await settle()).filter((p) => parseDue(p))).toEqual([]);
  });

  it("a job due now is pg-boss's plain wake, with no due notice", async () => {
    await prisma.$transaction((tx) => jobs.enqueue(tx, pingJob, { note: `${marker}-now` }));
    const notices = await settle();
    expect(notices).toContain(JOBS_QUEUE);
    expect(notices.filter((p) => parseDue(p))).toEqual([]);
  });

  it("a restarted worker arms the due times already queued, in one query", async () => {
    const { armPendingDue } = await import("@server/shared/jobs/jobs.work");
    await prisma.$transaction((tx) => jobs.enqueue(tx, pingJob, { note: `${marker}-pending` }, { startAfter: new Date(Date.now() + 120_000) }));
    let queries = 0;
    const boss = {
      getDb: () => ({
        executeSql: async (sql: string, params: unknown[]) => (queries++, { rows: await prisma.$queryRawUnsafe(sql, ...params) }),
      }),
    };
    expect(await armPendingDue(boss as never, JOBS_QUEUE)).toBeGreaterThanOrEqual(1);
    expect(queries).toBe(1);
    await settle();
  });

  it("a slotted later job announces too, and a second in its slot does not", async () => {
    const slot = `${marker}-slot`;
    const later = () => prisma.$transaction((tx) => jobs.enqueueLater(tx, pingJob, { note: slot }, { afterSeconds: 60, onePerSeconds: 3600, slot }));
    expect(await later()).toBe(true);
    expect(await later()).toBe(false);
    const notices = (await settle()).map(parseDue).filter(Boolean);
    expect(notices).toHaveLength(1);
    expect(notices[0]!.at).toBeGreaterThan(Date.now() + 55_000);
  });
});
