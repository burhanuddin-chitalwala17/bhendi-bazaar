"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { enhancementRunApiClient } from "@/components/product/enhancementRunApiClient";
import { ENHANCEMENT_STATE, type EnhancementDto } from "@server/content/enhancement.types";
import { autoScenesApiClient } from "./autoScenesApiClient";

const POLL_MS = 2_000;
/** Past this the shop lists without scenes: a picture is a bonus, never a wait. */
const GIVE_UP_MS = 120_000;

export const SCENES = { IDLE: "idle", MAKING: "making", READY: "ready", KEPT: "kept", NONE: "none" } as const;
export type ScenesState = (typeof SCENES)[keyof typeof SCENES];

interface Args {
  orgId: string;
  team: boolean;
  productId: string | null;
  /** True once the photos were read, so the product's type is known. Scenes start once, then never again. */
  start: boolean;
  /** Kept pictures join the draft's gallery after the shop's own. */
  land: (urls: string[]) => void;
}

/**
 * Two scenes of the cover, started when the photos were read and polled until they are proposed (auto-listing ux.md step 3).
 * Any refusal or failure ends in NONE and the shop carries on; "Use both" keeps each proposal, "Not these" discards them.
 */
export function useAutoScenes({ orgId, team, productId, start, land }: Args) {
  const [state, setState] = useState<ScenesState>(SCENES.IDLE);
  const [runs, setRuns] = useState<EnhancementDto[]>([]);
  const started = useRef(false);

  useEffect(() => {
    if (team || !start || !productId || started.current) return;
    started.current = true;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + GIVE_UP_MS;
    setState(SCENES.MAKING);

    const poll = async (ids: string[]) => {
      if (abort.signal.aborted) return;
      try {
        const now = await Promise.all(ids.map((id) => enhancementRunApiClient.get(orgId, id).then((r) => r.enhancement)));
        if (abort.signal.aborted) return;
        // An Improve with AI run keeps its picture as soon as it is made: ACCEPTED, with the picture's URL.
        const proposed = now.filter((r) => (r.state === ENHANCEMENT_STATE.ACCEPTED && !!r.resultRef) || r.state === ENHANCEMENT_STATE.PROPOSED);
        const open = now.some((r) => r.state === ENHANCEMENT_STATE.REQUESTED || r.state === ENHANCEMENT_STATE.RUNNING);
        if (!open || Date.now() > deadline) {
          setRuns(proposed);
          setState(proposed.length > 0 ? SCENES.READY : SCENES.NONE);
          return;
        }
      } catch {
        if (Date.now() > deadline) return setState(SCENES.NONE);
      }
      timer = setTimeout(() => void poll(ids), POLL_MS);
    };

    autoScenesApiClient
      .start(orgId, productId, abort.signal)
      .then(({ runs: made }) => (made.length === 0 ? setState(SCENES.NONE) : poll(made.map((r) => r.id))))
      .catch(() => !abort.signal.aborted && setState(SCENES.NONE));
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [orgId, team, productId, start]);

  const useBoth = useCallback(async () => {
    const kept = await Promise.all(runs.map((r) => (r.resultRef ? Promise.resolve(r.resultRef) : enhancementRunApiClient.decide(orgId, r.id, "accept").then((x) => x.enhancement.resultRef).catch(() => null))));
    land(kept.filter((ref): ref is string => !!ref));
    setState(SCENES.KEPT);
  }, [orgId, runs, land]);

  const skip = useCallback(async () => {
    // A kept picture stays in the shop's library (it was paid for); only an undecided one is discarded.
    await Promise.all(runs.filter((r) => r.state === ENHANCEMENT_STATE.PROPOSED).map((r) => enhancementRunApiClient.decide(orgId, r.id, "discard").catch(() => null)));
    setState(SCENES.NONE);
  }, [orgId, runs]);

  return { state, runs, useBoth, skip };
}
export type AutoScenes = ReturnType<typeof useAutoScenes>;
