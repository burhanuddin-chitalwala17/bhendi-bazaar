"use client";

import { useState } from "react";
import type { AutoButtonDTO } from "@server/automations/auto-replies.types";
import { autoRepliesApiClient } from "./autoRepliesApiClient";

export interface TryLine {
  from: "buyer" | "shop";
  text: string;
  buttons: AutoButtonDTO[];
  /** A reply nothing answered: the line says it is left for the shop. */
  quiet?: boolean;
}

/** Try it's pretend chat (D8): what the buyer typed or tapped, and what the replies would say; nothing is sent. */
export function useTryIt(orgId: string) {
  const [lines, setLines] = useState<TryLine[]>([]);
  const [handedOver, setHandedOver] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function ask(input: { text: string | null; button: AutoButtonDTO | null }) {
    if (waiting) return;
    const first = !lines.some((line) => line.from === "buyer");
    setLines((now) => [...now, { from: "buyer", text: input.button?.title ?? input.text ?? "", buttons: [] }]);
    setWaiting(true);
    setFailed(false);
    try {
      const answer = await autoRepliesApiClient.tryIt(orgId, { text: input.text, button: input.button?.payload ?? null, first, handedOver });
      setHandedOver(answer.handedOver);
      const replies: TryLine[] = answer.replies.map((reply) => ({ from: "shop", text: reply.text, buttons: reply.buttons }));
      setLines((now) => [...now, ...(replies.length ? replies : [{ from: "shop" as const, text: "", buttons: [], quiet: true }])]);
    } catch {
      setFailed(true);
    } finally {
      setWaiting(false);
    }
  }

  function reset() {
    setLines([]);
    setHandedOver(false);
    setFailed(false);
  }

  return { lines, waiting, failed, ask, reset };
}
