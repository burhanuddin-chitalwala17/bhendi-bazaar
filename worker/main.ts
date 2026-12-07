/**
 * The worker: a second entrypoint that runs jobs the site writes (ADR-0038 D3).
 *
 * This file is a composition root — the one place allowed to reach every domain
 * (ADR-0036) — because its whole job is to register each domain's handlers and start the
 * queue. It holds no logic of its own; a handler lives in the domain that owns the work.
 */
// A script, not the Next.js runtime: the env file is loaded here, as the seed does. In the
// container there is none and the environment comes from compose; that is fine.
import "dotenv/config";
import { PgBoss } from "pg-boss";
import { appEnv } from "@server/shared/app-env";
import { resolveJob, registeredJobTypes } from "@server/shared/jobs/jobs.registry";
import { heartbeatRepository } from "@server/shared/jobs/heartbeat.repository";
import {
  HEARTBEAT_INTERVAL_SECONDS,
  JOBS_INTERVALS,
  JOBS_NOTIFY_HEARTBEAT_MS,
  JOBS_POOL_MAX,
  JOBS_QUEUE,
  JOBS_SCHEMA,
  JOBS_SWITCHES,
} from "@server/shared/jobs/jobs.config";
import { registeredSchedules, startSchedules } from "@server/shared/jobs/jobs.schedule";
import { armPendingDue, isLastTry, startWorkLoops } from "@server/shared/jobs/jobs.work";
// Job registrations. Each domain adds its `*.jobs.ts` here and nowhere else.
import "@server/shared/jobs/ping.job";
import "@server/catalog/media.jobs";
import "@server/catalog/video.jobs";
import "@server/content/enhancement.jobs";
import "@server/payments/payment.jobs";
import "@server/channels/channels.jobs";
import "@server/inbox/inbox.jobs";
import "@server/automations/automations.jobs";
import "@server/listing/listing.jobs";
import "@server/requests/requests.jobs";
import "@server/notifications/notifications.jobs";
import "@server/checkout/fulfilment.jobs";
import "@server/audience/audience.jobs";
import "@server/campaigns/campaigns.jobs";
import "@server/social/social.jobs";
// Destination plugs (post-composer D2): each platform half registers itself on import.
import "@server/social/status-handoff.plug";
import "@server/channels/instagram-publish.service";

const VERSION = process.env.WORKER_VERSION ?? "dev";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

async function main() {
  const environment = appEnv();
  const boss = new PgBoss({
    connectionString: required("DATABASE_URL"),
    schema: JOBS_SCHEMA,
    max: JOBS_POOL_MAX,
    application_name: `worker-${environment}`,
    notifyHeartbeatIntervalMs: JOBS_NOTIFY_HEARTBEAT_MS,
    notifyHeartbeatTimeoutMs: JOBS_NOTIFY_HEARTBEAT_MS * 2,
    ...JOBS_SWITCHES,
    ...JOBS_INTERVALS,
  });

  boss.on("error", (error) => console.error("[worker] error", error));
  boss.on("warning", (warning) => console.warn("[worker] warning", warning.message));

  await boss.start();

  await startWorkLoops(boss, JOBS_QUEUE, async (job) => {
    const { definition, payload } = resolveJob(job.data);
    await definition.handler({ jobId: job.id, payload, lastTry: isLastTry(job) });
  });
  const pendingDue = await armPendingDue(boss, JOBS_QUEUE);

  const beat = async () => {
    try {
      await heartbeatRepository.beat({ environment, version: VERSION });
    } catch (error) {
      console.error("[worker] heartbeat failed", error);
    }
  };
  await beat();
  const heartbeat = setInterval(beat, HEARTBEAT_INTERVAL_SECONDS * 1000);

  // Recurring work is a timer here that enqueues; the queue runs it like any other job.
  const stopSchedules = startSchedules(({ data, options }) => boss.send(JOBS_QUEUE, data, options));

  console.log(
    `[worker] ${environment} ${VERSION} up; ${pendingDue} delayed due times armed; job types: ${registeredJobTypes().join(", ")}; schedules: ${
      registeredSchedules().map((s) => `${s.definition.type} every ${s.everySeconds}s`).join(", ") || "none"
    }`,
  );

  const shutdown = async (signal: string) => {
    console.log(`[worker] ${signal}, draining`);
    clearInterval(heartbeat);
    stopSchedules();
    // Finish what is running, take nothing new; a job that outlives the grace period is
    // re-fetched after expiry, which is why every handler is idempotent (ADR-0038 D4).
    await boss.stop({ graceful: true, timeout: 30_000 });
    process.exit(0);
  };
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  console.error("[worker] failed to start", error);
  process.exit(1);
});
