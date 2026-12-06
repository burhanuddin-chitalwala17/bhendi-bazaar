/**
 * Queue a name lookup for every DM thread still unnamed (inbox-instagram Q16): threads from before naming existed,
 * or whose person has not written since. The worker runs them. Against DATABASE_URL:
 *   npx tsx --env-file=.env.dev scripts/name-unnamed-threads.ts
 */
import "dotenv/config";
import { inboxNaming } from "@server/inbox/inbox-naming.service";
import { prisma } from "@server/shared/prisma";
import { SOCIAL_PLATFORM } from "@server/channels/social/types";

async function main() {
  const host = new URL(process.env.DATABASE_URL ?? "postgres://unset").hostname;
  const queued = await inboxNaming.queueUnnamed(Object.values(SOCIAL_PLATFORM));
  console.log(`[name-unnamed-threads] database ${host}: queued ${queued} thread(s); the worker names them over the next minutes.`);
}

main()
  .catch((error: unknown) => {
    console.error("[name-unnamed-threads] failed:", error instanceof Error ? error.message.split("\n")[0] : "error");
    process.exitCode = 1;
  })
  // The queue's client keeps timers running, so the script ends itself once the work is written.
  .finally(async () => {
    await prisma.$disconnect();
    process.exit();
  });
