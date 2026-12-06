/**
 * A delayed job's "due at" notice, sent on pg-boss's notify channel beside its plain queue-name
 * payloads (`announceDue` in jobs.enqueue.ts), and the worker's timers that turn it into a wake.
 */

/** Not a character a queue name uses, so a plain wake can never parse as a due one. */
const SEPARATOR = "#due#";
/** The worker's clock may run ahead of the database's; waking early finds nothing (the inbox allows 2.5 s). */
export const DUE_GRACE_MS = 3000;
/** Beyond this the backstop poll's few minutes late is noise, and setTimeout overflows past ~24 days. */
export const DUE_HORIZON_MS = 24 * 60 * 60 * 1000;

export const duePayload = (queue: string, at: Date): string => `${queue}${SEPARATOR}${at.getTime()}`;

export function parseDue(payload: string): { queue: string; at: number } | null {
  const i = payload.lastIndexOf(SEPARATOR);
  if (i <= 0) return null;
  const at = Number(payload.slice(i + SEPARATOR.length));
  return Number.isSafeInteger(at) ? { queue: payload.slice(0, i), at } : null;
}

/** One timer per queue and second, firing at the second's end, so a burst due together wakes the worker once. */
export function dueTimers(wake: (queue: string) => void, now: () => number = () => Date.now()) {
  const armed = new Map<string, ReturnType<typeof setTimeout>>();
  return {
    arm(queue: string, at: number): void {
      const second = Math.ceil(at / 1000);
      const delay = second * 1000 - now() + DUE_GRACE_MS;
      if (delay > DUE_HORIZON_MS) return;
      const key = `${queue}${SEPARATOR}${second}`;
      if (armed.has(key)) return;
      armed.set(
        key,
        setTimeout(() => {
          armed.delete(key);
          wake(queue);
        }, Math.max(0, delay)),
      );
    },
    get size() {
      return armed.size;
    },
  };
}
