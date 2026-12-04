import { z } from "zod";
import { registerJob } from "@server/shared/jobs/jobs.registry";
import { registerSchedule } from "@server/shared/jobs/jobs.schedule";
import { JOBS_SCHEDULE_MIN_INTERVAL_SECONDS } from "@server/shared/jobs/jobs.config";
import { runFulfilmentSweep } from "@server/checkout/fulfilment-nudges";
import { sweepMissingReceipts } from "@server/checkout/receipt-sweep";

/**
 * The 12 h and 24 h shop nudges and the 24 h-unbooked admin notice (order-fulfilment D18; R3a,
 * R4). Hourly, the schedule floor, so each can be up to an hour late; the 4th of 4 schedules.
 * Idempotent: every notice is unique per (parcel, kind, audience). It also writes a receipt a crash lost
 * (order-updates Q10), riding this slot because all four schedules are taken (JOBS_MAX_SCHEDULES).
 */
export const fulfilmentSweepJob = registerJob({
  type: "fulfilment.sweep",
  schema: z.object({}),
  handler: async ({ jobId }) => {
    // Each sweep's failure is its own: one throwing must not stop the other.
    const [nudges, receipts] = await Promise.allSettled([runFulfilmentSweep(), sweepMissingReceipts()]);
    if (nudges.status === "fulfilled") {
      const w = nudges.value;
      console.log(`[jobs] fulfilment.sweep ${jobId}: shop 12 h ${w.not_ready_12h}, shop 24 h ${w.not_ready_24h}, admin 24 h ready ${w.ready_24h}`);
    }
    if (receipts.status === "fulfilled") console.log(`[jobs] fulfilment.sweep ${jobId}: receipts ${receipts.value.written} of ${receipts.value.examined} paid`);
    for (const r of [nudges, receipts]) if (r.status === "rejected") throw r.reason;
  },
});

registerSchedule(fulfilmentSweepJob, {}, JOBS_SCHEDULE_MIN_INTERVAL_SECONDS);
