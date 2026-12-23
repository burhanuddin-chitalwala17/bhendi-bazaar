import type { BatchPhotoReport } from "@server/listing/bulk/batch.types";
import { PHOTO_STATE } from "@server/listing/bulk/batch.types";

/** Three retries a photo, each after a longer wait (bulk-photo-drop D2). */
export const RETRY_DELAYS_MS = [1_000, 3_000, 9_000] as const;

export const SEND = { WAITING: "waiting", UPLOADING: "uploading", UPLOADED: "uploaded", FAILED: "failed" } as const;
export type SendStatus = (typeof SEND)[keyof typeof SEND];

export interface SendJob {
  clientKey: string;
  file: File;
}

/** What the uploader needs of the world, so the queue is one function a test can drive without a network or a screen. */
export interface UploaderDeps {
  /** Bytes to the store; the asset id the server registered (or found by hash). */
  send(job: SendJob): Promise<string>;
  report(clientKey: string, report: BatchPhotoReport): Promise<void>;
  /** The server has this photograph: the device's copy goes. */
  confirmed(clientKey: string): Promise<void>;
  online(): boolean;
  waitOnline(): Promise<void>;
  sleep(ms: number): Promise<void>;
  onStatus(clientKey: string, status: SendStatus, tookMs?: number): void;
  cancelled(): boolean;
}

export interface UploadOutcome {
  uploaded: string[];
  failed: string[];
}

/**
 * Sends each photo, one at a time and in order. A photo is tried again up to three times with a wait; a failure while the
 * connection is gone does not use a try, the queue waits for the connection instead. A photo that is out of tries is
 * reported failed to the batch and left for "Try again". The report is its own step: bytes that landed are never sent twice.
 */
export async function uploadAll(jobs: readonly SendJob[], deps: UploaderDeps, delays: readonly number[] = RETRY_DELAYS_MS): Promise<UploadOutcome> {
  const outcome: UploadOutcome = { uploaded: [], failed: [] };
  for (const job of jobs) {
    if (deps.cancelled()) break;
    let assetId: string | null = null;
    let retries = 0;
    for (;;) {
      if (deps.cancelled()) return outcome;
      if (!deps.online()) await deps.waitOnline();
      const started = Date.now();
      deps.onStatus(job.clientKey, SEND.UPLOADING);
      try {
        assetId ??= await deps.send(job);
        await deps.report(job.clientKey, { state: PHOTO_STATE.UPLOADED, assetId });
        await deps.confirmed(job.clientKey);
        deps.onStatus(job.clientKey, SEND.UPLOADED, Date.now() - started);
        outcome.uploaded.push(job.clientKey);
        break;
      } catch {
        if (!deps.online()) continue;
        if (retries >= delays.length) {
          await deps.report(job.clientKey, { state: PHOTO_STATE.FAILED }).catch(() => undefined);
          deps.onStatus(job.clientKey, SEND.FAILED);
          outcome.failed.push(job.clientKey);
          break;
        }
        deps.onStatus(job.clientKey, SEND.WAITING);
        await deps.sleep(delays[retries]!);
        retries += 1;
      }
    }
  }
  return outcome;
}
