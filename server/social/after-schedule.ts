import type { Prisma } from "@prisma/client";

/**
 * What other modules do when a post is scheduled (comment-automations D2, post-composer Q6): a registry like
 * the destination plugs, so posting imports no automation. A hook reads before schedule's transaction and writes
 * inside it, so its rows exist exactly when the schedule does and the transaction holds one connection only.
 */

export interface ScheduledPost {
  orgId: string;
  postId: string;
  productIds: readonly string[];
  /** A destination where buyers can comment on the post (an Instagram feed post; a story or Status takes none). */
  commentable: boolean;
}

/** What a hook writes in schedule's transaction; null when it has nothing to write. */
export type AfterScheduleWrite = (tx: Prisma.TransactionClient) => Promise<void>;

export interface AfterScheduleHook {
  name: string;
  /** Reads what it needs, outside the transaction. */
  prepare(post: ScheduledPost): Promise<AfterScheduleWrite | null>;
}

const hooks = new Map<string, AfterScheduleHook>();

export function registerAfterSchedule(hook: AfterScheduleHook): AfterScheduleHook {
  if (hooks.has(hook.name)) throw new Error(`After-schedule hook "${hook.name}" is registered twice`);
  hooks.set(hook.name, hook);
  return hook;
}

export async function prepareAfterSchedule(post: ScheduledPost): Promise<AfterScheduleWrite[]> {
  const writes = await Promise.all([...hooks.values()].map((hook) => hook.prepare(post)));
  return writes.filter((w): w is AfterScheduleWrite => w !== null);
}

/** Test seam: forget every hook. */
export function resetAfterSchedule(): void {
  hooks.clear();
}
