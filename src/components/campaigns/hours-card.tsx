"use client";

import { useState } from "react";

import { FormInput } from "@/components/shared/forms/FormField";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { messagingHoursSchema, type MessagingHoursInput } from "@/lib/validation/schemas/messaging.schema";
import { WEEKDAYS, type MessagingPageDTO } from "@server/campaigns/campaigns.types";
import { messagingApiClient } from "./messagingApiClient";
import { MESSAGING_COPY } from "./messaging-copy";
import { hoursSummary } from "./messaging-view";
import { useMessagingForm } from "./useMessagingForms";

const COPY = MESSAGING_COPY.hours;
const OPEN_DAY = { open: "10:00", close: "21:00" };

/** Shop hours (ux.md journey 4): the summary, and a row per day to edit, with Same every day. */
export function HoursCard({ orgId, page, onSaved, onStale }: { orgId: string; page: MessagingPageDTO; onSaved: (p: MessagingPageDTO) => void; onStale: () => void }) {
  const [editing, setEditing] = useState(false);
  const form = useMessagingForm<MessagingHoursInput>({
    schema: messagingHoursSchema,
    defaultValues: { hours: page.settings.hours, version: page.settings.version },
    save: (data) => messagingApiClient.saveHours(orgId, { ...data, version: page.settings.version }),
    successMessage: COPY.saved,
    onSaved: (next) => {
      onSaved(next);
      form.reset({ hours: next.settings.hours, version: next.settings.version });
      setEditing(false);
    },
  });
  const hours = form.watch("hours");
  const sameEveryDay = () => {
    const first = WEEKDAYS.map((d) => hours[d]).find(Boolean) ?? OPEN_DAY;
    for (const day of WEEKDAYS) form.setValue(`hours.${day}`, { ...first }, { shouldDirty: true });
  };

  return (
    <section className="space-y-3 rounded-card border border-border bg-card p-4" aria-labelledby="shop-hours">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 id="shop-hours" className="text-body font-semibold">{COPY.title}</h2>
          <p className="text-small">{hoursSummary(page.settings.hours)}</p>
        </div>
        {!editing && (
          <Button variant="outline" className="min-h-11" onClick={() => setEditing(true)}>
            {COPY.edit}
          </Button>
        )}
      </div>
      <p className="text-small text-muted-foreground">{COPY.note}</p>
      {editing && (
        <form onSubmit={form.onSubmit} className="space-y-3" noValidate>
          <Button type="button" variant="ghost" className="min-h-11 px-0" onClick={sameEveryDay}>
            {COPY.sameEveryDay}
          </Button>
          {WEEKDAYS.map((day) => {
            const slot = hours[day];
            const error = form.formState.errors.hours?.[day];
            return (
              <div key={day} className="grid grid-cols-[3rem_1fr] items-center gap-2 md:grid-cols-[3rem_8rem_1fr_1fr]">
                <span className="text-small font-medium">{COPY.days[day]}</span>
                <Checkbox
                  label={COPY.closed}
                  checked={slot === null}
                  onChange={(e) => form.setValue(`hours.${day}`, e.target.checked ? null : { ...OPEN_DAY }, { shouldDirty: true })}
                />
                {slot && (
                  <div className="col-span-2 grid grid-cols-2 gap-2 md:col-span-2">
                    <FormInput type="time" label={COPY.opens} {...form.register(`hours.${day}.open`)} error={error && "open" in error ? error.open?.message : undefined} />
                    <FormInput type="time" label={COPY.closes} {...form.register(`hours.${day}.close`)} error={error && "close" in error ? error.close?.message : undefined} />
                  </div>
                )}
              </div>
            );
          })}
          {form.formError && <p role="alert" className="text-small text-destructive">{form.formError}</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            {form.stale ? (
              <Button type="button" variant="outline" className="min-h-11" onClick={onStale}>{MESSAGING_COPY.reload}</Button>
            ) : (
              <Button type="submit" className="min-h-11" pending={form.isSubmitting}>{form.isSubmitting ? COPY.saving : COPY.save}</Button>
            )}
            <Button type="button" variant="outline" className="min-h-11" onClick={() => { form.reset(); setEditing(false); }}>{COPY.cancel}</Button>
          </div>
        </form>
      )}
    </section>
  );
}
