"use client";


import { ResourceList, type ResourceColumn } from "@/components/shared/resource-list";
import type { ContactImportDTO } from "@server/audience/contact-import.types";
import type { ContactListDTO } from "@server/audience/contact-list.types";
import { LISTS_COPY } from "./audience-copy";

/** What a list holds, in its own words: its conditions, or how many were picked. */
function describe(list: ContactListDTO, categoryName: (id: string) => string | undefined, fileName: (id: string) => string | undefined): string {
  if (list.picked !== null) return LISTS_COPY.picked(list.picked);
  const f = list.filter;
  if (!f) return "";
  const parts = [
    ...f.categoryIds.map((id) => `${LISTS_COPY.boughtFrom}: ${categoryName(id) ?? ""}`),
    ...(f.wishlisted ? [LISTS_COPY.wishlisted] : []),
    ...(f.orderedWithinDays !== null ? [LISTS_COPY.orderedInLast(f.orderedWithinDays)] : []),
    ...(f.importId ? [`${LISTS_COPY.fromFile}: ${fileName(f.importId) ?? ""}`] : []),
  ];
  return parts.length > 0 ? parts.join(" · ") : LISTS_COPY.everyoneOptedIn;
}

/** The shop's lists: each with its opted-in count, read now (R5). */
export function ListsTable({ lists, categories, files }: { lists: ContactListDTO[]; categories: { id: string; name: string }[]; files: ContactImportDTO[] }) {
  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name;
  const fileName = (id: string) => files.find((f) => f.id === id)?.filename;
  const columns: ResourceColumn<ContactListDTO>[] = [
    { key: "name", label: LISTS_COPY.name, phone: "title", cell: (l) => l.name },
    { key: "what", label: LISTS_COPY.listsLabel, phone: "meta", cell: (l) => describe(l, categoryName, fileName) },
    { key: "optedIn", label: LISTS_COPY.optedInColumn, phone: "status", cell: (l) => LISTS_COPY.optedIn(l.optedIn) },
  ];
  return <ResourceList rows={lists} rowKey={(l) => l.id} columns={columns} label={LISTS_COPY.listsLabel} empty={{ title: LISTS_COPY.empty, description: LISTS_COPY.emptyHint }} />;
}
