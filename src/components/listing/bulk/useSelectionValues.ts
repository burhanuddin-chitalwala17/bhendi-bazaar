"use client";

import { useCallback, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { PRODUCT_REFUSAL, VALUE_FIELD, type ProductOutcomeDTO } from "@server/listing/bulk/batch.types";
import { batchApiClient } from "./batchApiClient";
import { BULK_COPY } from "./bulk-copy";
import type { ActiveClock } from "./active-clock";
import type { AdoptedVersions } from "./useAdoptedVersions";

export type CardField = typeof VALUE_FIELD.PRICE | typeof VALUE_FIELD.STOCK | typeof VALUE_FIELD.WEIGHT;

/** What the shop confirms in B6: one number for some products, or a number each, shown back before anything is saved. */
export interface ValuePlan {
  field: CardField;
  /** `amount` is what the server takes: rupees, a count, or kilograms; `shown` is how the shop typed it. */
  lines: Array<{ productIds: string[]; names: Array<string | null>; amount: number; shown: string }>;
  locationId: string | null;
  locationName: string | null;
  /** Each product's version at the time of the card; a newer one adopted from an earlier write wins. */
  versions: Record<string, number>;
  /** The family the same price covers, for B7's "Prices:" line. */
  family: { name: string; colours: number } | null;
}

export const VALUE_PHASE = { IDLE: "idle", BUSY: "busy", FAILED: "failed", UNUSUAL: "unusual", DONE: "done" } as const;
export type ValuePhase = (typeof VALUE_PHASE)[keyof typeof VALUE_PHASE];

export interface ValueResult {
  applied: number;
  /** Names of products that were changed elsewhere meanwhile (B6 Partial). */
  notOn: string[];
  /** How many of the plan's lines went through: a retry carries on from the next. */
  lines: number;
}

interface Options {
  orgId: string;
  batchId: string;
  refresh: () => Promise<unknown>;
  clock: ActiveClock;
  versions: AdoptedVersions;
}

const refusedNames = (products: readonly ProductOutcomeDTO[]) =>
  products.flatMap((p) => (p.status === "refused" && p.reason === PRODUCT_REFUSAL.CHANGED ? [p.name?.trim() || BULK_COPY.card.untitled] : []));

/**
 * Price, stock or packed weight set once for a selection (bulk-photo-drop D8, B6). The plan is shown back first; the call is made
 * only on "Yes". A price far outside the category's range is asked for again once, and the same amount typed again goes through.
 */
export function useSelectionValues({ orgId, batchId, refresh, clock, versions }: Options) {
  const [plan, setPlan] = useState<ValuePlan | null>(null);
  const [phase, setPhase] = useState<ValuePhase>(VALUE_PHASE.IDLE);
  const [failure, setFailure] = useState<string | null>(null);
  const [unusual, setUnusual] = useState<{ amount: number; category: string | null } | null>(null);
  const [result, setResult] = useState<ValueResult | null>(null);
  const [flagged, setFlagged] = useState<number | null>(null);
  /** The price just confirmed for a family, for B7's line. */
  const [confirmed, setConfirmed] = useState<{ rupees: number; family: { name: string; colours: number } } | null>(null);

  const open = useCallback((next: ValuePlan) => {
    setPlan(next);
    setFlagged(null);
    setPhase(VALUE_PHASE.IDLE);
    setFailure(null);
    setResult(null);
    setUnusual(null);
  }, []);

  const close = useCallback(() => {
    setPlan(null);
    setFlagged(null);
    setResult(null);
    setPhase(VALUE_PHASE.IDLE);
    setFailure(null);
    setResult(null);
    setUnusual(null);
  }, []);

  const confirm = useCallback(async () => {
    if (!plan) return;
    const taken = clock.take();
    setPhase(VALUE_PHASE.BUSY);
    setFailure(null);
    let applied = result?.applied ?? 0;
    let lines = result?.lines ?? 0;
    const notOn: string[] = [...(result?.notOn ?? [])];
    try {
      for (const line of plan.lines.slice(lines)) {
        const reply = await batchApiClient.setValues(orgId, batchId, {
          field: plan.field,
          amount: line.amount,
          ...(plan.field === VALUE_FIELD.PRICE && flagged === line.amount ? { confirmUnusual: true } : {}),
          ...(plan.locationId ? { locationId: plan.locationId } : {}),
          products: line.productIds.map((productId) => ({ productId, seenVersion: versions.seen(productId, plan.versions[productId] ?? 1) })),
          activeSeconds: lines === 0 ? taken : 0,
        });
        if (reply.status === "unusual") {
          // The server recorded nothing on this reply, so the seconds go back (unless an earlier line carried them).
          if (lines === 0) clock.give(taken);
          setUnusual({ amount: line.amount, category: reply.category });
          setFlagged(line.amount);
          setResult({ applied, notOn, lines });
          setPhase(VALUE_PHASE.UNUSUAL);
          return;
        }
        versions.adopt(reply.products);
        applied += reply.applied;
        lines += 1;
        notOn.push(...refusedNames(reply.products));
      }
      if (plan.field === VALUE_FIELD.PRICE && plan.family && plan.lines.length === 1 && applied > 0) setConfirmed({ rupees: plan.lines[0]!.amount, family: plan.family });
      setResult({ applied, notOn, lines });
      setPhase(VALUE_PHASE.DONE);
      await refresh();
    } catch (error) {
      if (lines === 0) clock.give(taken);
      setResult({ applied, notOn, lines });
      const detail = error instanceof ApiError ? error.details[0]?.message : undefined;
      setFailure(error instanceof ApiError && (error.mayHaveLanded || (error.status === 400 && detail)) ? (detail ?? error.message) : BULK_COPY.price.saveFailed);
      setPhase(VALUE_PHASE.FAILED);
    }
  }, [batchId, clock, flagged, orgId, plan, refresh, result, versions]);

  return { plan, phase, failure, unusual, result, confirmed, open, close, confirm };
}

export type SelectionValues = ReturnType<typeof useSelectionValues>;
