"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api-error";
import type { AutoRepliesTabDTO, AutoReplySettingsChange, AutoReplyTimingChange } from "@server/automations/auto-replies.types";
import { AUTO_REPLIES_COPY } from "./auto-replies-copy";
import { autoRepliesApiClient } from "./autoRepliesApiClient";

type Change = { kind: "settings"; change: Omit<AutoReplySettingsChange, "version"> } | { kind: "timing"; change: AutoReplyTimingChange };

const CONFLICT = 409;

/**
 * The Auto-replies tab's state (ux.md): each field saves on its own at the version last read. A failed save stays
 * beside its field with Try again; a stale one reloads what is stored and says so.
 */
export function useAutoReplies(orgId: string, initial: AutoRepliesTabDTO) {
  const [tab, setTab] = useState(initial);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ field: string; attempt: Change } | null>(null);
  const [stale, setStale] = useState(false);
  // Saves go one after another, each at the version the last one answered: two quick edits are not a conflict.
  const latest = useRef(initial);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const apply = (next: AutoRepliesTabDTO) => {
    latest.current = next;
    setTab(next);
  };

  const run = useCallback(
    (field: string, attempt: Change, done?: (next: AutoRepliesTabDTO) => void) => {
      const step = async () => {
        setPending(field);
        setFailed(null);
        setStale(false);
        try {
          const { tab: next } =
            attempt.kind === "settings"
              ? await autoRepliesApiClient.save(orgId, { ...attempt.change, version: latest.current.settings.version })
              : await autoRepliesApiClient.timing(orgId, attempt.change);
          apply(next);
          done?.(next);
        } catch (error) {
          if (error instanceof ApiError && error.status === CONFLICT) {
            setStale(true);
            apply((await autoRepliesApiClient.read(orgId).catch(() => ({ tab: latest.current }))).tab);
          } else {
            setFailed({ field, attempt });
          }
        } finally {
          setPending(null);
        }
      };
      queue.current = queue.current.then(step);
      return queue.current;
    },
    [orgId],
  );

  const save = (field: string, change: Omit<AutoReplySettingsChange, "version">) => run(field, { kind: "settings", change });
  const saveTiming = (field: string, change: AutoReplyTimingChange) => run(field, { kind: "timing", change });
  const setEnabled = (enabled: boolean) =>
    run("enabled", { kind: "settings", change: { enabled } }, () => toast.success(enabled ? AUTO_REPLIES_COPY.on : AUTO_REPLIES_COPY.off));
  const retry = () => failed && run(failed.field, failed.attempt);

  return { tab, pending, failedField: failed?.field ?? null, stale, save, saveTiming, setEnabled, retry };
}
