/**
 * What the daily `social.retention` pass deletes beyond Meta's raw events (social-selling D15): each
 * domain holding social data registers its own when the worker starts, as forgetters do, so channels
 * runs them all and imports none.
 */

export interface Retainer {
  name: string;
  /** Deletes what is past due as of `now`, in batches; answers how many rows went. Idempotent. */
  run(now: Date): Promise<number>;
}

const retainers: Retainer[] = [];

export function registerRetainer(retainer: Retainer): void {
  if (retainers.some((existing) => existing.name === retainer.name)) throw new Error(`Retainer "${retainer.name}" is registered twice`);
  retainers.push(retainer);
}

export function allRetainers(): readonly Retainer[] {
  return retainers;
}

/** Test seam. */
export function resetRetainers(): void {
  retainers.length = 0;
}
