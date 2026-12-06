import { z } from "zod";
import { enqueue, enqueueLater, type EnqueueTx } from "./jobs.enqueue";
import type { JobSpec } from "./jobs.types";

/**
 * "This shop's WhatsApp catalogue may be out of step" (whatsapp-catalogue D3): shared so catalog and
 * promotions say it without importing channels, which handles it in `server/channels/channels.jobs.ts`.
 * `orgId` null is every shop, for a platform offer.
 */

const payload = z.object({ orgId: z.string().nullable() });
export type CatalogueDirtyPayload = z.infer<typeof payload>;

export const catalogueDirtySpec: JobSpec<CatalogueDirtyPayload> = {
  type: "social.catalogue-dirty",
  schema: payload,
  // A worker still on the version before this type keeps it until the new one is up.
  retry: { limit: 12, delaySeconds: 60 },
};

/**
 * One job per shop per window, run when its window has closed, so every change in the window is read
 * by it; 4 minutes, now woken on time (`announceDue`), keeps a change well inside Q4's 15 (Q18).
 */
export const CATALOGUE_DIRTY_WINDOW_SECONDS = 240;

export async function catalogueDirty(db: EnqueueTx, orgIds: ReadonlyArray<string | null>): Promise<void> {
  for (const orgId of new Set(orgIds)) {
    await enqueueLater(db, catalogueDirtySpec, { orgId }, {
      afterSeconds: CATALOGUE_DIRTY_WINDOW_SECONDS,
      onePerSeconds: CATALOGUE_DIRTY_WINDOW_SECONDS,
      slot: orgId ?? "every-shop",
    });
  }
}

/** A change that happens on its own at a known time, an offer starting or ending (spec R4). */
export async function catalogueDirtyAt(db: EnqueueTx, orgId: string | null, at: Date, now = new Date()): Promise<void> {
  if (at.getTime() <= now.getTime()) return;
  await enqueue(db, catalogueDirtySpec, { orgId }, { startAfter: at });
}
