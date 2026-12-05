"use client";

import { toast } from "sonner";

import { useMutation } from "@/hooks/core/useMutation";
import { useServerForm } from "@/hooks/core/useServerForm";
import { listNameSchema, type ListNameInput } from "@/lib/validation/schemas/audience-list.schema";
import type { ListSelection } from "@server/audience/contact-list.types";
import { LISTS_COPY } from "./audience-copy";
import { listsApiClient } from "./audienceApiClient";

/** New list from these (A7): a name, then "4 opted in of 12". */
export function useNewPickedList(orgId: string, selection: ListSelection, onSaved: () => void) {
  return useServerForm<ListNameInput>({
    schema: listNameSchema,
    defaultValues: { name: "" },
    fallbackMessage: LISTS_COPY.saveFailed,
    submit: async ({ name }) => {
      const { list } = await listsApiClient.create(orgId, { name, selection });
      toast.success(LISTS_COPY.optedInOf(list.optedIn, list.picked ?? 0));
    },
    onSuccess: onSaved,
  });
}

/** Add to list (Q21): one call per list tapped. */
export function useAddToList(orgId: string, selection: ListSelection, onSaved: () => void) {
  const { mutate, isLoading } = useMutation((listId: string) => listsApiClient.addTo(orgId, listId, selection), {
    errorMessage: LISTS_COPY.saveFailed,
    onSuccess: ({ list }) => {
      toast.success(LISTS_COPY.optedInOf(list.optedIn, list.picked));
      onSaved();
    },
  });
  return { add: (listId: string) => mutate(listId).catch(() => undefined), adding: isLoading };
}
