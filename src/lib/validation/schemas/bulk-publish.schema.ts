import { z } from "zod";

/** A change to a bulk run under review (bulk-publish R3, R4), at the version the screen read. */
const change = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("tick"),
      ticked: z.boolean(),
      productIds: z.array(z.string().min(1).max(64)).min(1).max(1000).optional(),
      action: z.enum(["create", "update"]).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("page"),
      productId: z.string().min(1).max(64),
      mode: z.enum(["offer", "new"]),
      targetExternalId: z.string().trim().min(1).max(64).nullable(),
    })
    .strict(),
  z.object({ kind: z.literal("accept_all") }).strict(),
]);

export const bulkRunChangeSchema = z.object({ version: z.number().int().min(0), change }).strict();
export type BulkRunChangeInput = z.input<typeof bulkRunChangeSchema>;

export const bulkRunSendSchema = z.object({ version: z.number().int().min(0) }).strict();
export type BulkRunSendInput = z.input<typeof bulkRunSendSchema>;
