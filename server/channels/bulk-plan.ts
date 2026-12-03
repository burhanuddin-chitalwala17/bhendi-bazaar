import { CATALOGUE_LEFT_OUT } from "./whatsapp-catalogue/item";
import { CATALOGUE_ITEM_STATE, CATALOGUE_OP } from "./whatsapp-catalogue/catalogue.repository";
import { BULK_FIX, type BulkCountsDTO, type BulkFix, type BulkFixGroupDTO } from "./bulk-publish.types";

/** bulk-publish D1, D4: every product counted once, each problem grouped by its fix. Pure. */

export interface BulkProblem {
  fix: BulkFix;
  fact?: string;
  label?: string;
}

export interface BulkSubject {
  id: string;
  /** Archived: left out by the shop (Q4). */
  archived: boolean;
  /** Already on the channel. */
  there: boolean;
  problems: readonly BulkProblem[];
}

export interface BulkPlan {
  counts: BulkCountsDTO;
  groups: BulkFixGroupDTO[];
}

const keyOf = (p: BulkProblem) => (p.fact ? `${p.fix}:${p.fact}` : p.label ? `${p.fix}:${p.label}` : p.fix);

/** Left out before there before a fix: an archived product is never asked to be fixed, a listed one is already there. */
export function planBulk(subjects: readonly BulkSubject[]): BulkPlan {
  const counts: BulkCountsDTO = { there: 0, ready: 0, needsFix: 0, leftOut: 0 };
  const groups = new Map<string, BulkFixGroupDTO>();
  for (const s of subjects) {
    if (s.archived) counts.leftOut += 1;
    else if (s.there) counts.there += 1;
    else if (s.problems.length === 0) counts.ready += 1;
    else {
      counts.needsFix += 1;
      for (const p of s.problems) {
        const key = keyOf(p);
        const group = groups.get(key) ?? { key, fix: p.fix, fact: p.fact ?? null, label: p.label ?? null, productIds: [] };
        if (!group.productIds.includes(s.id)) group.productIds.push(s.id);
        groups.set(key, group);
      }
    }
  }
  return { counts, groups: [...groups.values()].sort((a, b) => b.productIds.length - a.productIds.length || a.key.localeCompare(b.key)) };
}

/** A product's photo and text problems on a marketplace; its first real photograph is the main image. */
export function photoAndTextProblems(
  product: { description: string; photos: ReadonlyArray<{ aiMade: boolean; tooSmall: boolean }> },
): BulkProblem[] {
  const out: BulkProblem[] = [];
  const main = product.photos.find((p) => !p.aiMade);
  if (product.photos.length === 0) out.push({ fix: BULK_FIX.NO_PHOTO });
  else if (!main) out.push({ fix: BULK_FIX.AI_ONLY });
  else if (main.tooSmall) out.push({ fix: BULK_FIX.PHOTO_TOO_SMALL });
  if (product.description.trim().length === 0) out.push({ fix: BULK_FIX.NO_DESCRIPTION });
  return out;
}

const CATALOGUE_FIX: Record<string, BulkFix> = {
  [CATALOGUE_LEFT_OUT.NO_PHOTO]: BULK_FIX.NO_PHOTO,
  [CATALOGUE_LEFT_OUT.AI_ONLY]: BULK_FIX.AI_ONLY,
  [CATALOGUE_LEFT_OUT.NO_DESCRIPTION]: BULK_FIX.NO_DESCRIPTION,
};

/**
 * A shop's product as WhatsApp's catalogue holds it (D4, Q4): archived is left out; no row yet, or Pending to go,
 * is ready (the sync adds it by itself); Sent is there; a left-out reason, or one being taken off for it, is a fix.
 */
export function catalogueSubject(
  product: { id: string; archived: boolean },
  item: { state: string; op: string | null; reasonCode: string | null } | undefined,
): BulkSubject {
  const base = { id: product.id, archived: product.archived, there: false, problems: [] as BulkProblem[] };
  if (!item) return base;
  if (item.state === CATALOGUE_ITEM_STATE.SENT) return { ...base, there: true };
  if (item.state === CATALOGUE_ITEM_STATE.REFUSED) return { ...base, problems: [{ fix: BULK_FIX.REFUSED }] };
  const leaving = item.state === CATALOGUE_ITEM_STATE.PENDING && item.op === CATALOGUE_OP.DELETE;
  if (item.state !== CATALOGUE_ITEM_STATE.LEFT_OUT && !leaving) return base;
  // Not live while not archived: the shop itself is withdrawn, which no fix here answers.
  if (!item.reasonCode || item.reasonCode === CATALOGUE_LEFT_OUT.NOT_LIVE) return { ...base, archived: true };
  // A reason this build does not know still keeps it off WhatsApp: shown, never counted as ready.
  return { ...base, problems: [{ fix: CATALOGUE_FIX[item.reasonCode] ?? BULK_FIX.REFUSED }] };
}
