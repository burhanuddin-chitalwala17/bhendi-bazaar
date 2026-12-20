import { NOT_SURE_LABEL, productCount } from "@server/listing/bulk/sort";
import type { BatchGroupDTO, GroupWrite } from "@server/listing/bulk/batch.types";
import { BULK_COPY } from "./bulk-copy";

/** The shop's groups while it checks them (B3): edits are local until saved, and pure so each rule is one test. */
export interface EditGroup {
  key: string;
  label: string;
  notSure: boolean;
  familyKey: string | null;
  colours: Record<string, string>;
  photoAssetIds: string[];
}

const NEW_GROUP_LABEL = BULK_COPY.groups.madeLabel;

let counter = 0;
export const nextKey = () => `edit-${(counter += 1)}`;

export const fromBatch = (groups: readonly BatchGroupDTO[]): EditGroup[] =>
  groups.map((g) => ({ key: g.id, label: g.label, notSure: g.notSure, familyKey: g.familyKey, colours: { ...g.colours }, photoAssetIds: [...g.photoAssetIds] }));

/** A group with no photo is not a group, and Not sure sits last. */
export function tidy(groups: readonly EditGroup[]): EditGroup[] {
  const kept = groups.filter((g) => g.photoAssetIds.length > 0);
  return [...kept.filter((g) => !g.notSure), ...kept.filter((g) => g.notSure)];
}

export const toWrite = (groups: readonly EditGroup[]): GroupWrite[] =>
  tidy(groups).map((g) => ({
    label: g.label, notSure: g.notSure, familyKey: g.notSure ? null : g.familyKey, colours: g.notSure ? {} : g.colours, photoAssetIds: g.photoAssetIds,
  }));

export const productsOf = (groups: readonly EditGroup[]): number => productCount(toWrite(groups));
export const photoCount = (groups: readonly EditGroup[]): number => groups.reduce((n, g) => n + g.photoAssetIds.length, 0);

/** The colours a family group names, in the order its photos first show them. */
export const coloursIn = (g: Pick<EditGroup, "colours" | "photoAssetIds">): string[] => [...new Set(g.photoAssetIds.flatMap((id) => (g.colours[id] ? [g.colours[id]!] : [])))];

function without(g: EditGroup, ids: ReadonlySet<string>): EditGroup {
  return { ...g, photoAssetIds: g.photoAssetIds.filter((id) => !ids.has(id)), colours: Object.fromEntries(Object.entries(g.colours).filter(([id]) => !ids.has(id))) };
}

/** Where a moved photo goes: a group, a new product, or Not sure. */
export type MoveTarget = { to: "group"; key: string } | { to: "new" } | { to: "notSure" };

export function movePhotos(groups: readonly EditGroup[], assetIds: readonly string[], target: MoveTarget, key: string = nextKey()): EditGroup[] {
  const moving = new Set(assetIds);
  const placed = assetIds.filter((id) => groups.some((g) => g.photoAssetIds.includes(id)));
  if (placed.length === 0) return [...groups];
  const rest = groups.map((g) => without(g, moving));
  if (target.to === "new") return tidy([...rest, { key, label: NEW_GROUP_LABEL, notSure: false, familyKey: null, colours: {}, photoAssetIds: placed }]);
  if (target.to === "notSure") {
    const held = rest.find((g) => g.notSure);
    if (held) return tidy(rest.map((g) => (g === held ? { ...g, photoAssetIds: [...g.photoAssetIds, ...placed] } : g)));
    return tidy([...rest, { key, label: NOT_SURE_LABEL, notSure: true, familyKey: null, colours: {}, photoAssetIds: placed }]);
  }
  const into = rest.find((g) => g.key === target.key);
  if (!into) return [...groups];
  return tidy(rest.map((g) => (g === into ? { ...g, photoAssetIds: [...g.photoAssetIds, ...placed] } : g)));
}

/** `fromKey` joins `intoKey`: one product, the first's name. Two colours of one family stay a family; any other join is one plain product. */
export function joinGroups(groups: readonly EditGroup[], intoKey: string, fromKey: string): EditGroup[] {
  const into = groups.find((g) => g.key === intoKey);
  const from = groups.find((g) => g.key === fromKey);
  if (!into || !from || into === from) return [...groups];
  const sameFamily = into.familyKey !== null && into.familyKey === from.familyKey;
  const merged: EditGroup = {
    ...into,
    notSure: into.notSure && from.notSure,
    familyKey: sameFamily ? into.familyKey : null,
    colours: sameFamily ? { ...from.colours, ...into.colours } : {},
    photoAssetIds: [...into.photoAssetIds, ...from.photoAssetIds],
  };
  return tidy(groups.filter((g) => g !== from).map((g) => (g === into ? merged : g)));
}

/** Each photo of a group becomes a product of its own. */
export function splitGroup(groups: readonly EditGroup[], key: string): EditGroup[] {
  const group = groups.find((g) => g.key === key);
  if (!group || group.photoAssetIds.length < 2) return [...groups];
  const parts = group.photoAssetIds.map((id, i): EditGroup => ({
    key: i === 0 ? group.key : nextKey(), label: group.label, notSure: group.notSure, familyKey: null, colours: {}, photoAssetIds: [id],
  }));
  return tidy(groups.flatMap((g) => (g === group ? parts : [g])));
}

/** "Not the same design" (B3): a family's colours stop being one family; each colour is a product on its own. */
export function notSameDesign(groups: readonly EditGroup[], key: string): EditGroup[] {
  const group = groups.find((g) => g.key === key);
  if (!group?.familyKey) return [...groups];
  const colours = coloursIn(group);
  const byColour = new Map<string, string[]>();
  for (const id of group.photoAssetIds) {
    const colour = group.colours[id] ?? colours[0] ?? "";
    byColour.set(colour, [...(byColour.get(colour) ?? []), id]);
  }
  const parts = [...byColour.values()].map((ids, i): EditGroup => ({
    key: i === 0 ? group.key : nextKey(), label: group.label, notSure: false, familyKey: null, colours: {}, photoAssetIds: ids,
  }));
  return tidy(groups.flatMap((g) => (g === group ? parts : [g])));
}

export const removePhotos = (groups: readonly EditGroup[], assetIds: readonly string[]): EditGroup[] => {
  const gone = new Set(assetIds);
  return tidy(groups.map((g) => without(g, gone)));
};

export const removeGroup = (groups: readonly EditGroup[], key: string): EditGroup[] => tidy(groups.filter((g) => g.key !== key));
