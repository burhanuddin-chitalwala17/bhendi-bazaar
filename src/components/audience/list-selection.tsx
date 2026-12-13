"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { FormInput } from "@/components/shared/forms/FormField";
import { FormDialog } from "@/components/shared/overlays/form-dialog";
import { ResponsivePicker } from "@/components/shared/overlays/responsive-picker";
import { SelectionBar } from "@/components/shared/selection-bar";
import type { ListSelection } from "@server/audience/contact-list.types";
import { LISTS_COPY } from "./audience-copy";
import { useAddToList, useNewPickedList } from "./useSaveList";

interface ListSelectionBarProps {
  orgId: string;
  count: number;
  selection: ListSelection;
  pickedLists: { id: string; name: string }[];
  selectAll?: { label: string; onClick: () => void };
  onClear: () => void;
}

/** "12 selected · Add to list · New list from these" (ux.md journey 4, A7, Q21). */
export function ListSelectionBar({ orgId, count, selection, pickedLists, selectAll, onClear }: ListSelectionBarProps) {
  const [naming, setNaming] = useState(false);
  const [picking, setPicking] = useState(false);
  const done = () => {
    setNaming(false);
    setPicking(false);
    onClear();
  };
  const form = useNewPickedList(orgId, selection, done);
  const { add, adding } = useAddToList(orgId, selection, done);

  return (
    <>
      <SelectionBar
        count={count}
        noun={LISTS_COPY.selected}
        onClear={onClear}
        selectAll={selectAll}
        width="narrow"
        actions={[
          {
            label: LISTS_COPY.addToList,
            onClick: () => setPicking(true),
            pending: adding,
            wrap: (button) => (
              <ResponsivePicker open={picking} onOpenChange={setPicking} trigger={button} title={LISTS_COPY.pickList}>
                {pickedLists.length === 0 ? (
                  <p className="p-3 text-small text-muted-foreground">{LISTS_COPY.noPickedLists}</p>
                ) : (
                  <ul className="flex flex-col">
                    {pickedLists.map((list) => (
                      <li key={list.id}>
                        <Button type="button" variant="ghost" className="h-auto w-full justify-start whitespace-normal" onClick={() => add(list.id)}>
                          {list.name}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </ResponsivePicker>
            ),
          },
          { label: LISTS_COPY.newFromThese, onClick: () => setNaming(true) },
        ]}
      />
      <FormDialog open={naming} onOpenChange={setNaming} title={LISTS_COPY.newFromThese} description={LISTS_COPY.onlyOptedIn}>
        <form onSubmit={form.onSubmit} noValidate className="space-y-3 pt-2">
          <FormInput label={LISTS_COPY.name} placeholder={LISTS_COPY.namePlaceholder} error={form.formState.errors.name?.message} {...form.register("name")} />
          {form.formError && (
            <p role="alert" className="text-small text-destructive">
              {form.formError}
            </p>
          )}
          <div className="flex flex-col gap-2 md:flex-row-reverse">
            <Button type="submit" size="lg" pending={form.isSubmitting}>
              {form.isSubmitting ? LISTS_COPY.saving : LISTS_COPY.saveList}
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={() => setNaming(false)}>
              {LISTS_COPY.cancel}
            </Button>
          </div>
        </form>
      </FormDialog>
    </>
  );
}
