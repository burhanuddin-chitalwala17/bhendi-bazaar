import type { GroupWrite } from "./batch.types";

/** Pure rules for making drafts from groups (bulk-photo-drop D5). No database, no model. */

/** A group before it is made, with the id its rows are known by. */
export type PlannedGroup = GroupWrite & { id: string };

/** The colours a group names, in the order its photos first show them. */
export function coloursOf(group: Pick<GroupWrite, "colours" | "photoAssetIds">): string[] {
  const seen = new Set<string>();
  for (const id of group.photoAssetIds) {
    const colour = group.colours[id]?.trim();
    if (colour) seen.add(colour);
  }
  return [...seen];
}

/**
 * The groups still to make, as products (programme Q14): a Not sure group makes none; a family of two or more colours is a
 * group per colour, all sharing one key so they are members of one family (a photo with no colour named goes with the first
 * colour); a family key held by nobody else is no family at all. `madeKeys` are the family keys of groups already made, so
 * a retry after part of a batch was made keeps those families whole.
 */
export function planProducts(groups: readonly PlannedGroup[], madeKeys: ReadonlyArray<string | null>): GroupWrite[] {
  const planned: GroupWrite[] = [];
  for (const g of groups) {
    if (g.notSure) continue;
    const colours = g.familyKey ? coloursOf(g) : [];
    if (g.familyKey && colours.length >= 2) {
      colours.forEach((colour, i) => {
        const photoAssetIds = g.photoAssetIds.filter((id) => {
          const own = g.colours[id]?.trim();
          return own ? own === colour : i === 0;
        });
        planned.push({
          label: g.label, notSure: false, familyKey: `family:${g.id}`, photoAssetIds,
          colours: Object.fromEntries(photoAssetIds.flatMap((id) => (g.colours[id]?.trim() ? [[id, colour] as const] : []))),
        });
      });
    } else {
      planned.push({ label: g.label, notSure: false, familyKey: g.familyKey, colours: g.colours, photoAssetIds: g.photoAssetIds });
    }
  }
  // A key shared by no one else names no family: one colour of a design is a product, not a family of one.
  const held = (key: string) => planned.filter((p) => p.familyKey === key).length + madeKeys.filter((k) => k === key).length;
  return planned.map((p) => (p.familyKey && held(p.familyKey) < 2 ? { ...p, familyKey: null, colours: {} } : p));
}

/** What a colour name the model wrote becomes as a stored answer: the list's key when the name matches one, else the name as written. */
export function colourAnswer(name: string, options: ReadonlyArray<{ key: string; label: string }>): string {
  const wanted = name.trim().toLowerCase();
  return options.find((o) => o.key.toLowerCase() === wanted || o.label.toLowerCase() === wanted)?.key ?? name.trim();
}
