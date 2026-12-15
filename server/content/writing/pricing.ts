import { microUsdToPaise } from "@server/content/generation/pricing";
import type { WritingUsage } from "@server/content/writing/writing.types";

/**
 * Text is billed per token, in and out, thinking counted as out (ai-listing-assist trd D4). Prices
 * are dated rows so a change on a named instant needs no deploy on the day (H9). Micro-dollars per
 * million tokens, so every published price is a whole number and nothing here is a float.
 */
export interface TokenPriceRow {
  /** The instant the price starts, in UTC. */
  from: string;
  inputPerMillion: number;
  outputPerMillion: number;
  /** Where it was read, and when. */
  source: string;
}

export interface PerTokenRule {
  kind: "perToken";
  /** Oldest first. */
  rows: readonly TokenPriceRow[];
}

/** The row in force at `at`; the call's start decides, not its end. */
export function rowAt(rule: PerTokenRule, at: Date): TokenPriceRow {
  let found: TokenPriceRow | undefined;
  for (const row of rule.rows) if (Date.parse(row.from) <= at.getTime()) found = row;
  if (!found) throw new Error(`No price in force at ${at.toISOString()}`);
  return found;
}

/** What a call costs in micro-dollars, rounded up: we never record spending less than we spent. */
export function tokenPriceMicroUsd(rule: PerTokenRule, usage: Pick<WritingUsage, "inputTokens" | "outputTokens" | "thinkingTokens">, at: Date): number {
  const row = rowAt(rule, at);
  const out = usage.outputTokens + usage.thinkingTokens;
  return Math.ceil((usage.inputTokens * row.inputPerMillion + out * row.outputPerMillion) / 1_000_000);
}

/** Micro-dollars to paise at a stored day's rate: the image port's rule, reused (trd D4). */
export const writingPaise = (microUsd: number, paisePerUsd: number) => microUsdToPaise(microUsd, paisePerUsd);
