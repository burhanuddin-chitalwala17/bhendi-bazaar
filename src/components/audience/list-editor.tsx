"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { FormInput } from "@/components/shared/forms/FormField";
import { FormDialog } from "@/components/shared/overlays/form-dialog";
import type { ContactImportDTO } from "@server/audience/contact-import.types";
import { LISTS_COPY } from "./audience-copy";
import { useFilterCount, useListFilter, useSaveFilterList } from "./useListEditor";

const DAY_CHOICES = [7, 30, 90, 365] as const;

/** New list by filter (A4, Q17): name, conditions, the live opted-in count, Save list. */
export function ListEditor({ orgId, categories, files }: { orgId: string; categories: { id: string; name: string }[]; files: ContactImportDTO[] }) {
  const [open, setOpen] = useState(false);
  const conditions = useListFilter();
  const { filter } = conditions;
  const count = useFilterCount(orgId, filter, open);
  const form = useSaveFilterList(orgId, filter, () => {
    setOpen(false);
    conditions.reset();
    form.reset();
  });

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Icon name="add" />
        {LISTS_COPY.newList}
      </Button>
      <FormDialog open={open} onOpenChange={setOpen} title={LISTS_COPY.newList} description={LISTS_COPY.onlyOptedIn}>
        <form onSubmit={form.onSubmit} noValidate className="space-y-3 pt-2">
          <FormInput label={LISTS_COPY.name} placeholder={LISTS_COPY.namePlaceholder} error={form.formState.errors.name?.message} {...form.register("name")} />
          <div className="space-y-1">
            <Label htmlFor="list-bought-from">{LISTS_COPY.boughtFrom}</Label>
            <Select id="list-bought-from" value={filter.categoryIds[0] ?? ""} onChange={(e) => conditions.setCategory(e.target.value)}>
              <option value="">{LISTS_COPY.anyCategory}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="list-ordered-within">{LISTS_COPY.orderedWithin}</Label>
            <Select
              id="list-ordered-within"
              value={filter.orderedWithinDays ?? ""}
              onChange={(e) => conditions.setDays(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">{LISTS_COPY.anyTime}</option>
              {DAY_CHOICES.map((d) => (
                <option key={d} value={d}>
                  {LISTS_COPY.days(d)}
                </option>
              ))}
            </Select>
          </div>
          {files.length > 0 && (
            <div className="space-y-1">
              <Label htmlFor="list-from-file">{LISTS_COPY.fromFile}</Label>
              <Select id="list-from-file" value={filter.importId ?? ""} onChange={(e) => conditions.setFile(e.target.value)}>
                <option value="">{LISTS_COPY.anyFile}</option>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.filename}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="flex min-h-11 items-center justify-between gap-3">
            <Label htmlFor="list-wishlisted">{LISTS_COPY.wishlisted}</Label>
            <Switch id="list-wishlisted" checked={filter.wishlisted} onCheckedChange={conditions.setWishlisted} />
          </div>
          <p aria-live="polite" className="text-title font-semibold tabular-nums">
            {count.error ? LISTS_COPY.countFailed : count.data && !count.loading ? LISTS_COPY.optedIn(count.data.optedIn) : LISTS_COPY.counting}
          </p>
          {form.formError && (
            <p role="alert" className="text-small text-destructive">
              {form.formError}
            </p>
          )}
          <div className="flex flex-col gap-2 md:flex-row-reverse">
            <Button type="submit" size="lg" pending={form.isSubmitting}>
              {form.isSubmitting ? LISTS_COPY.saving : LISTS_COPY.saveList}
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={() => setOpen(false)}>
              {LISTS_COPY.cancel}
            </Button>
          </div>
        </form>
      </FormDialog>
    </>
  );
}
