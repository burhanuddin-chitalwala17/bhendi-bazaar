import { z } from "zod";
import type { JobSpec } from "@server/shared/jobs/jobs.types";

const payload = z.object({ orgId: z.string().min(1), importId: z.string().min(1) });
export type ImportContactsPayload = z.infer<typeof payload>;

/** A file's valid rows added as Not yet contacts, 500 at a time (audience D3). Handled in `audience.jobs.ts`. */
export const importContactsSpec: JobSpec<ImportContactsPayload> = {
  type: "audience.import-contacts",
  schema: payload,
  group: (p) => p.orgId,
};
