"use client";

import { useRouter } from "next/navigation";

import {
  ListPagination,
  ResourceList,
  type ResourceColumn,
} from "@/components/shared/resource-list";
import type {
  ContactPageDTO,
  ContactRowDTO,
} from "@server/audience/audience-view.types";
import { ROUTES } from "@server/shared/routes";
import { AUDIENCE_COPY, CONTACT_SOURCE_WORD } from "./audience-copy";
import { ConsentBadges } from "./consent-badges";
import { ListSelectionBar } from "./list-selection";
import { useListSelection } from "./useListSelection";
import { LISTS_COPY } from "./audience-copy";

interface ContactListProps {
  orgId: string;
  chip: string;
  q?: string;
  page: ContactPageDTO;
  empty: { title: string; description: string };
  /** The shop's picked lists, for Add to list (Q21). */
  pickedLists: { id: string; name: string }[];
}

/** The Audience rows: a phone row each, a table from `md:` (ux.md "Phone / tablet / desktop"). */
export function ContactList({
  orgId,
  chip,
  q,
  page,
  empty,
  pickedLists,
}: ContactListProps) {
  const router = useRouter();
  const picked = useListSelection(chip, q);
  const everyRowPicked =
    page.rows.length > 0 && page.rows.every((r) => picked.selected.has(r.id));
  const columns: ResourceColumn<ContactRowDTO>[] = [
    {
      key: "name",
      label: AUDIENCE_COPY.columns.name,
      phone: "title",
      cell: (r) => r.name ?? AUDIENCE_COPY.noName,
    },
    {
      key: "phone",
      label: AUDIENCE_COPY.columns.phone,
      phone: "meta",
      cell: (r) =>
        r.phoneLast4
          ? AUDIENCE_COPY.masked(r.phoneLast4)
          : AUDIENCE_COPY.noPhone,
    },
    {
      key: "consent",
      label: AUDIENCE_COPY.columns.consent,
      phone: "status",
      cell: (r) => <ConsentBadges whatsapp={r.whatsapp} email={r.email} />,
    },
    {
      key: "source",
      label: AUDIENCE_COPY.columns.source,
      cell: (r) =>
        r.removedFromPhone
          ? AUDIENCE_COPY.removedFromPhone
          : CONTACT_SOURCE_WORD[r.source],
    },
  ];
  const totalPages = Math.max(1, Math.ceil(page.total / page.pageSize));
  return (
    <>
      <ResourceList
        selection={{ selected: picked.selected, onChange: picked.onChange }}
        rows={page.rows}
        rowKey={(r) => r.id}
        columns={columns}
        label={AUDIENCE_COPY.listLabel}
        rowHref={(r) => ROUTES.org.customerContact(orgId, r.id)}
        empty={empty}
        footer={
          page.total > page.rows.length || page.page > 1 ? (
            <ListPagination
              page={page.page}
              totalPages={totalPages}
              total={page.total}
              shown={page.rows.length}
              pageSize={page.pageSize}
              onPageChange={(next) =>
                router.push(
                  ROUTES.org.customers(orgId, {
                    chip,
                    q,
                    page: next,
                    size: page.pageSize,
                  }),
                )
              }
              onPageSizeChange={(size) =>
                router.push(ROUTES.org.customers(orgId, { chip, q, size }))
              }
            />
          ) : undefined
        }
      />
      <ListSelectionBar
        orgId={orgId}
        count={picked.allMatching ? page.total : picked.selected.size}
        selection={picked.selection}
        pickedLists={pickedLists}
        selectAll={
          everyRowPicked && !picked.allMatching && page.total > page.rows.length
            ? {
                label: LISTS_COPY.selectAll(page.total),
                onClick: picked.selectAll,
              }
            : undefined
        }
        onClear={picked.clear}
      />
    </>
  );
}
