/**
 * What an organisation earned and what the platform kept (org-payouts D2, D4).
 *
 * Pure, like the offer engine: the ledger's arithmetic is the thing an organisation
 * will query, so it has to be testable without a database and reproducible from the
 * same inputs a year later.
 *
 * The decision this file exists to enforce: **commission is charged on what the
 * organisation's goods earned after the organisation's own discount, and before any
 * discount the platform chose to fund.** Basing it on what the buyer paid would
 * quietly make the organisation co-fund the platform's campaign.
 */

import { applyBps } from "@server/promotions/allocation";
import { categoryAncestry, type CategoryParents } from "@server/promotions/targeting";

/** 2% on every sale (owner, 2026-12-11). Mirrors `Org.commissionBps`'s column default. */
export const DEFAULT_COMMISSION_BPS = 200;

/** `categoryId -> rateBps`, an org's overrides of its own default. */
export type CommissionRules = ReadonlyMap<string, number>;

/**
 * The rate for one item: the nearest ancestor category carrying a rule, else the
 * organisation's default (D4b).
 *
 * Unambiguous because a product sits in exactly one category, so it has one ancestry
 * and therefore one rate. Nearest-wins is what lets a rate on a parent mean "unless a
 * child says otherwise" with no precedence field to configure.
 */
export function resolveRateBps(
  categoryId: string,
  parents: CategoryParents,
  rules: CommissionRules,
  orgDefaultBps: number
): number {
  for (const ancestor of categoryAncestry(categoryId, parents)) {
    const rate = rules.get(ancestor);
    if (rate !== undefined) return rate;
  }
  return orgDefaultBps;
}

/** One order line's contribution to an organisation's entry. */
export interface LedgerLineInput {
  /** Null where there is no order behind the line — a manual adjustment (spec R5). */
  orderItemId: string | null;
  categoryId: string;
  /** `unitPrice * quantity` — the list value of the goods, before any discount. */
  grossPaise: number;
  /** The part of this line's discount the organisation bore. */
  orgFundedPaise: number;
}

export interface ComputedLedgerLine {
  /** Null on a manual adjustment's line, which has no order behind it (spec R5). */
  orderItemId: string | null;
  basePaise: number;
  rateBps: number;
  commissionPaise: number;
}

export interface LedgerEntryComputation {
  grossItemsPaise: number;
  orgFundedDiscountPaise: number;
  platformFundedDiscountPaise: number;
  commissionBasePaise: number;
  commissionPaise: number;
  payablePaise: number;
  /** True when the platform funded more than it earned here (D12). */
  isNegativeMargin: boolean;
  lines: ComputedLedgerLine[];
}

/**
 * Compute one organisation's entry for one order.
 *
 * Commission is summed per line rather than taken on the total, because rates resolve
 * per item and one entry can carry several (D4c). That is also why the rate lives on
 * the line and not on the entry — for an order spanning two categories there is no
 * single "the organisation's rate".
 */
export function computeLedgerEntry(input: {
  lines: readonly LedgerLineInput[];
  /** Total the platform funded across these lines. Excluded from the base. */
  platformFundedPaise: number;
  parents: CategoryParents;
  rules: CommissionRules;
  orgDefaultBps: number;
}): LedgerEntryComputation {
  const lines: ComputedLedgerLine[] = input.lines.map((line) => {
    const basePaise = line.grossPaise - line.orgFundedPaise;
    const rateBps = resolveRateBps(line.categoryId, input.parents, input.rules, input.orgDefaultBps);
    return {
      orderItemId: line.orderItemId,
      basePaise,
      rateBps,
      commissionPaise: applyBps(basePaise, rateBps),
    };
  });

  const grossItemsPaise = input.lines.reduce((s, l) => s + l.grossPaise, 0);
  const orgFundedDiscountPaise = input.lines.reduce((s, l) => s + l.orgFundedPaise, 0);
  const commissionBasePaise = lines.reduce((s, l) => s + l.basePaise, 0);
  const commissionPaise = lines.reduce((s, l) => s + l.commissionPaise, 0);
  const payablePaise = commissionBasePaise - commissionPaise;

  return {
    grossItemsPaise,
    orgFundedDiscountPaise,
    platformFundedDiscountPaise: input.platformFundedPaise,
    commissionBasePaise,
    commissionPaise,
    payablePaise,
    isNegativeMargin: commissionPaise - input.platformFundedPaise < 0,
    lines,
  };
}

/**
 * What the platform is left with on an entry: its commission, less whatever it chose
 * to fund. Goes negative when it outbids an organisation more deeply than it earns —
 * a real outcome, and always the platform's own decision.
 */
export function platformNetPaise(entry: {
  commissionPaise: number;
  platformFundedDiscountPaise: number;
}): number {
  return entry.commissionPaise - entry.platformFundedDiscountPaise;
}

/** What the buyer actually paid for the goods in an entry. */
export function buyerPaidPaise(entry: {
  grossItemsPaise: number;
  orgFundedDiscountPaise: number;
  platformFundedDiscountPaise: number;
}): number {
  return (
    entry.grossItemsPaise - entry.orgFundedDiscountPaise - entry.platformFundedDiscountPaise
  );
}

/** What an organisation is shown for one order (D13). */
export interface OrgEarningsProjection {
  grossItemsPaise: number;
  orgFundedDiscountPaise: number;
  /** Null when the platform funded nothing — the section is omitted rather than zeroed. */
  platformContributionPaise: number | null;
  buyerPaidPaise: number;
  commissionPaise: number;
  payablePaise: number;
  rates: ComputedLedgerLine[];
}

/**
 * Project a written entry onto what its organisation sees.
 *
 * A projection, never a second calculation (D13): it reads `payable` and the lines
 * exactly as stored, because recomputing an organisation's earnings from prices for
 * its own screen is how two audiences come to see two numbers for one order.
 *
 * It discloses the platform's contribution rather than hiding it (D13a) — without it,
 * an organisation credited on more than the buyer paid is looking at an unexplained
 * gap, which reads as an error rather than as the platform having spent to move stock.
 */
export function projectForOrg(entry: {
  grossItemsPaise: number;
  orgFundedDiscountPaise: number;
  platformFundedDiscountPaise: number;
  commissionPaise: number;
  payablePaise: number;
  lines: readonly ComputedLedgerLine[];
}): OrgEarningsProjection {
  return {
    grossItemsPaise: entry.grossItemsPaise,
    orgFundedDiscountPaise: entry.orgFundedDiscountPaise,
    platformContributionPaise:
      entry.platformFundedDiscountPaise > 0 ? entry.platformFundedDiscountPaise : null,
    buyerPaidPaise: buyerPaidPaise(entry),
    commissionPaise: entry.commissionPaise,
    payablePaise: entry.payablePaise,
    rates: [...entry.lines],
  };
}

/** A sold line as a parcel reversal needs it: the order line's split and the sale line's figures. */
export interface ReversibleLine {
  orderItemId: string;
  /** Units sold on the line. */
  quantity: number;
  orgFundedPaise: number;
  platformFundedPaise: number;
  /** The sale line's own figures, rate already applied — never recomputed (payouts R4). */
  basePaise: number;
  rateBps: number;
  commissionPaise: number;
}

export interface ParcelReversalLine extends ComputedLedgerLine {
  orderItemId: string;
  quantity: number;
}

/** Positive figures; the repository writes them negated. */
export interface ParcelReversal {
  grossItemsPaise: number;
  orgFundedDiscountPaise: number;
  platformFundedDiscountPaise: number;
  commissionBasePaise: number;
  commissionPaise: number;
  payablePaise: number;
  lines: ParcelReversalLine[];
}

/** Units of a line already reversed. An order-wide reversal has no quantity: the whole line (Q6). */
export function reversedQuantity(lineQuantity: number, prior: readonly (number | null)[]): number {
  const sum = prior.reduce<number>((s, q) => s + (q ?? lineQuantity), 0);
  return Math.min(sum, lineQuantity);
}

/** Cumulative floor: over any split of `total` units, the parts sum to `x` exactly (D2). */
const share = (x: number, from: number, to: number, total: number) =>
  Math.floor((x * to) / total) - Math.floor((x * from) / total);

/**
 * What one parcel undoes of an org's sale (offers-hardening D2). Gross is base plus org-funded,
 * not floored on its own, so each part keeps `base = gross − orgFunded` and none goes negative.
 * Null when every line is already fully reversed.
 */
export function computeParcelReversal(
  items: readonly { line: ReversibleLine; reversedQuantity: number; parcelQuantity: number }[]
): ParcelReversal | null {
  const parts = items.flatMap(({ line, reversedQuantity: from, parcelQuantity }) => {
    const to = Math.min(from + parcelQuantity, line.quantity);
    if (to <= from) return [];
    const Q = line.quantity;
    const basePaise = share(line.basePaise, from, to, Q);
    const orgFundedPaise = share(line.orgFundedPaise, from, to, Q);
    return [{
      line: {
        orderItemId: line.orderItemId,
        quantity: to - from,
        basePaise,
        rateBps: line.rateBps,
        commissionPaise: share(line.commissionPaise, from, to, Q),
      },
      orgFundedPaise,
      platformFundedPaise: share(line.platformFundedPaise, from, to, Q),
    }];
  });
  if (parts.length === 0) return null;

  const sum = (pick: (p: (typeof parts)[number]) => number) => parts.reduce((s, p) => s + pick(p), 0);
  const commissionBasePaise = sum((p) => p.line.basePaise);
  const orgFundedDiscountPaise = sum((p) => p.orgFundedPaise);
  const commissionPaise = sum((p) => p.line.commissionPaise);
  return {
    grossItemsPaise: commissionBasePaise + orgFundedDiscountPaise,
    orgFundedDiscountPaise,
    platformFundedDiscountPaise: sum((p) => p.platformFundedPaise),
    commissionBasePaise,
    commissionPaise,
    payablePaise: commissionBasePaise - commissionPaise,
    lines: parts.map((p) => p.line),
  };
}

/** An entry's six figures. */
export type LedgerHeader = Omit<ParcelReversal, "lines">;

/**
 * A parcel's share of a manually edited sale's header (offers-hardening Q12): the admin's
 * correction is what was owed, so each figure is split by the cumulative share of gross reversed
 * and a full return sums to the edited header exactly. Lines stay as computed.
 */
export function proRataHeader(
  header: LedgerHeader,
  lines: readonly { line: ReversibleLine; from: number; to: number }[]
): LedgerHeader {
  const grossAt = (l: ReversibleLine, k: number) =>
    share(l.basePaise, 0, k, l.quantity) + share(l.orgFundedPaise, 0, k, l.quantity);
  const total = lines.reduce((s, { line }) => s + line.basePaise + line.orgFundedPaise, 0);
  // Free goods have no gross to weigh by; units are the fallback.
  const weigh = total > 0
    ? (pick: "from" | "to") => lines.reduce((s, l) => s + grossAt(l.line, l[pick]), 0)
    : (pick: "from" | "to") => lines.reduce((s, l) => s + l[pick], 0);
  const whole = total > 0 ? total : lines.reduce((s, l) => s + l.line.quantity, 0);
  const [before, after] = [weigh("from"), weigh("to")];
  const part = (x: number) => share(x, before, after, whole);
  const grossItemsPaise = part(header.grossItemsPaise);
  const orgFundedDiscountPaise = part(header.orgFundedDiscountPaise);
  return {
    grossItemsPaise,
    orgFundedDiscountPaise,
    platformFundedDiscountPaise: part(header.platformFundedDiscountPaise),
    // Derived, not split: the table checks base = gross − orgFunded on every row.
    commissionBasePaise: grossItemsPaise - orgFundedDiscountPaise,
    commissionPaise: part(header.commissionPaise),
    payablePaise: part(header.payablePaise),
  };
}
