"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api-error";
import { BULK_RUN_STATE, type BulkRunDTO } from "@server/channels/bulk-publish.types";
import type { BulkRunChangeInput } from "@/lib/validation/schemas/bulk-publish.schema";
import type { ListingSource } from "@server/channels/channel-connection.types";

import { bulkPublishApiClient } from "./bulkPublishApiClient";
import { BULK } from "./bulk-publish-copy";
import { sendAnswer, type SendAnswer } from "./bulk-steps";

/** How often a run at work is read again, and when a tab left open stops asking: past the 30 minutes after which u2 sets a stalled run aside. */
export const BULK_POLL_MS = 3_000;
export const BULK_POLL_LIMIT_MS = 35 * 60_000;

const atWork = (run: BulkRunDTO | null) => run?.state === BULK_RUN_STATE.SUGGESTING || run?.state === BULK_RUN_STATE.SENDING;

/**
 * A bulk run on the page (bulk-publish R3–R6): started on demand, followed while its pages are suggested or it is
 * sent, changed and sent only at the version the screen read. A 409 means another tab moved it: read it again.
 */
export function useBulkRun(orgId: string, source: ListingSource, label: string, initial: BulkRunDTO | null) {
  const [run, setRun] = useState<BulkRunDTO | null>(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  }, [run]);

  const following = atWork(run);
  const runId = run?.id;
  useEffect(() => {
    if (!following || !runId) return;
    const startedAt = Date.now();
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function tick() {
      if (Date.now() - startedAt >= BULK_POLL_LIMIT_MS) return;
      try {
        const next = await bulkPublishApiClient.run(orgId, source, runId!, abort.signal);
        if (abort.signal.aborted) return;
        if (runRef.current?.state === BULK_RUN_STATE.SENDING && next.state === BULK_RUN_STATE.DONE) toast.success(BULK.sent(next.progress.done));
        setRun(next);
        if (!atWork(next)) return;
      } catch {
        if (abort.signal.aborted) return;
      }
      timer = setTimeout(tick, BULK_POLL_MS);
    }
    timer = setTimeout(tick, BULK_POLL_MS);
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [following, runId, orgId, source]);

  async function act<T>(name: string, call: () => Promise<T>): Promise<T | null> {
    if (busy) return null;
    setBusy(name);
    try {
      return await call();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409 && runRef.current) {
        toast.info(BULK.changedElsewhere);
        await reread();
      } else toast.error(error instanceof ApiError ? error.message : BULK.failed);
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function reread() {
    const current = runRef.current;
    if (!current) return;
    try {
      setRun(await bulkPublishApiClient.run(orgId, source, current.id));
    } catch {
      toast.error(BULK.failed);
    }
  }

  async function start() {
    const made = await act("start", () => bulkPublishApiClient.start(orgId, source));
    if (made) setRun(made);
  }

  async function change(change: BulkRunChangeInput["change"], name = "change") {
    const current = runRef.current;
    if (!current) return;
    const next = await act(name, () => bulkPublishApiClient.change(orgId, source, current.id, { version: current.version, change }));
    if (next) setRun(next);
  }

  /** Send's answer for the page to act on; null when the call itself failed. */
  async function send(): Promise<SendAnswer | null> {
    const current = runRef.current;
    if (!current) return null;
    const result = await act("send", () => bulkPublishApiClient.send(orgId, source, current.id, { version: current.version }));
    if (!result) return null;
    const answer = sendAnswer(result, label);
    if (answer.kind === "sent" || answer.kind === "reread") await reread();
    return answer;
  }

  return { run, busy, start, change, send, reread };
}
