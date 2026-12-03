"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { useAsyncData } from "@/hooks/core/useAsyncData";
import { useServerForm } from "@/hooks/core/useServerForm";
import { listNameSchema, type ListNameInput } from "@/lib/validation/schemas/audience-list.schema";
import type { ListFilter } from "@server/audience/contact-list.types";
import { LISTS_COPY } from "./audience-copy";
import { listsApiClient } from "./audienceApiClient";

const NO_CONDITIONS: ListFilter = { categoryIds: [], wishlisted: false, orderedWithinDays: null, importId: null };

/** The filter list's conditions, held while it is made. */
export function useListFilter() {
  const [filter, setFilter] = useState<ListFilter>(NO_CONDITIONS);
  return {
    filter,
    setCategory: (id: string) => setFilter((f) => ({ ...f, categoryIds: id ? [id] : [] })),
    setWishlisted: (wishlisted: boolean) => setFilter((f) => ({ ...f, wishlisted })),
    setDays: (days: number | null) => setFilter((f) => ({ ...f, orderedWithinDays: days })),
    setFile: (id: string) => setFilter((f) => ({ ...f, importId: id || null })),
    reset: () => setFilter(NO_CONDITIONS),
  };
}

/** "38 opted in", counted again on every change to the conditions (ux.md journey 4). */
export function useFilterCount(orgId: string, filter: ListFilter, enabled: boolean) {
  return useAsyncData((signal) => listsApiClient.count(orgId, filter, signal), { enabled, refetchDependencies: [JSON.stringify(filter), enabled] });
}

/** Save list: the name with the conditions beside it; the Lists page reads itself again. */
export function useSaveFilterList(orgId: string, filter: ListFilter, onSaved: () => void) {
  const router = useRouter();
  return useServerForm<ListNameInput>({
    schema: listNameSchema,
    defaultValues: { name: "" },
    fallbackMessage: LISTS_COPY.saveFailed,
    submit: async ({ name }) => {
      const { list } = await listsApiClient.create(orgId, { name, filter });
      toast.success(LISTS_COPY.optedIn(list.optedIn));
    },
    onSuccess: () => {
      onSaved();
      router.refresh();
    },
  });
}
