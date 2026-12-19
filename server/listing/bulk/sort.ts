import type { BulkGroupReply } from "@server/content/writing/writing.types";
import { BATCH_GROUP_MAX, BATCH_MESSAGE, type GroupWrite } from "./batch.types";

/** Pure rules for sorting and for the shop's group edits (bulk-photo-drop D3, D4). No database, no model. */

export const NOT_SURE_LABEL = "Not sure";
export const ONE_GROUP_LABEL = "All photos";

/** Each colour of a family is a product of its own (programme Q14); a Not sure group makes none. */
export function productCount(groups: readonly Pick<GroupWrite, "notSure" | "familyKey" | "colours">[]): number {
  return groups.reduce((total, g) => {
    if (g.notSure) return total;
    if (!g.familyKey) return total + 1;
    return total + Math.max(1, new Set(Object.values(g.colours)).size);
  }, 0);
}

/** Every photo in one group, for a sort that failed or was skipped (R11, programme Q16). */
export const oneGroup = (assetIds: readonly string[]): GroupWrite[] => [
  { label: ONE_GROUP_LABEL, notSure: false, familyKey: null, colours: {}, photoAssetIds: [...assetIds] },
];

/**
 * The model's numbered answer as groups of asset ids. `assetIds[0]` is photo 1. `reply` was parsed by the port, so every
 * number is placed once; one that does not resolve is skipped here rather than trusted.
 */
export function groupsFromReply(reply: BulkGroupReply, assetIds: readonly string[]): GroupWrite[] {
  const groups: GroupWrite[] = [];
  for (const g of reply.groups) {
    const members = g.photos.flatMap((n) => (assetIds[n - 1] ? [assetIds[n - 1]!] : []));
    if (members.length === 0) continue;
    const colours: Record<string, string> = {};
    if (g.familyKey) for (const n of g.photos) if (assetIds[n - 1] && g.colours[n]) colours[assetIds[n - 1]!] = g.colours[n]!;
    groups.push({ label: g.label, notSure: false, familyKey: g.familyKey, colours, photoAssetIds: members });
  }
  const unsure = reply.notSure.flatMap((n) => (assetIds[n - 1] ? [assetIds[n - 1]!] : []));
  if (unsure.length > 0) groups.push({ label: NOT_SURE_LABEL, notSure: true, familyKey: null, colours: {}, photoAssetIds: unsure });
  return groups;
}

/**
 * The shop's edited list against what the batch holds (D4): every photo in at most one group, only the batch's own
 * uploaded photos, at most 20 products, one Not sure group. Returns the refusal's words, or null when it holds.
 */
export function checkGroups(groups: readonly GroupWrite[], assetIds: ReadonlySet<string>): string | null {
  if (groups.filter((g) => g.notSure).length > 1) return BATCH_MESSAGE.ONE_NOT_SURE;
  const seen = new Set<string>();
  for (const g of groups) {
    for (const id of g.photoAssetIds) {
      if (!assetIds.has(id)) return BATCH_MESSAGE.PHOTO_NOT_IN_BATCH;
      if (seen.has(id)) return BATCH_MESSAGE.PHOTO_TWICE;
      seen.add(id);
    }
  }
  if (productCount(groups) > BATCH_GROUP_MAX) return BATCH_MESSAGE.TOO_MANY_PRODUCTS;
  return null;
}

/** A family's colours name only its own photos, and only a family has colours. */
export function tidyGroup(g: GroupWrite): GroupWrite {
  const own = new Set(g.photoAssetIds);
  const colours = g.familyKey ? Object.fromEntries(Object.entries(g.colours).filter(([id]) => own.has(id))) : {};
  return { ...g, colours, familyKey: g.familyKey || null };
}
