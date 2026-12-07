"use client";

import { FormInput } from "@/components/shared/forms/FormField";
import { Button } from "@/components/ui/button";
import { messagingAdvancedSchema, type MessagingAdvancedInput } from "@/lib/validation/schemas/messaging.schema";
import type { MessagingAdvanced, MessagingPageDTO } from "@server/campaigns/campaigns.types";
import { messagingApiClient } from "./messagingApiClient";
import { MESSAGING_COPY } from "./messaging-copy";
import { useMessagingForm } from "./useMessagingForms";

const COPY = MESSAGING_COPY.advanced;

const advancedOf = (s: MessagingAdvanced): MessagingAdvanced => ({
  howOftenDay: s.howOftenDay,
  howOftenWeek: s.howOftenWeek,
  greetingDelaySeconds: s.greetingDelaySeconds,
  botPauseHours: s.botPauseHours,
  alertsPerProductPerDay: s.alertsPerProductPerDay,
});

/** Advanced, folded (ux.md journey 5): each setting with its default, and Reset to default. */
export function AdvancedFold({ orgId, page, onSaved, onStale }: { orgId: string; page: MessagingPageDTO; onSaved: (p: MessagingPageDTO) => void; onStale: () => void }) {
  const form = useMessagingForm<MessagingAdvancedInput>({
    schema: messagingAdvancedSchema,
    defaultValues: { ...advancedOf(page.settings), version: page.settings.version },
    save: (data) => messagingApiClient.saveAdvanced(orgId, { ...data, version: page.settings.version }),
    successMessage: COPY.saved,
    onSaved: (next) => {
      onSaved(next);
      form.reset({ ...advancedOf(next.settings), version: next.settings.version });
    },
  });
  const errors = form.formState.errors;
  const num = (name: keyof MessagingAdvanced) => form.register(name, { valueAsNumber: true });

  return (
    <details className="rounded-card border border-border bg-card p-4">
      <summary className="min-h-11 cursor-pointer text-body font-semibold">{COPY.title}</summary>
      <form onSubmit={form.onSubmit} className="mt-3 space-y-4" noValidate>
        <fieldset className="space-y-2">
          <legend className="text-small font-medium">{COPY.howOften}</legend>
          <div className="grid grid-cols-2 gap-2">
            <FormInput type="number" inputMode="numeric" label={COPY.howOftenDay} {...num("howOftenDay")} error={errors.howOftenDay?.message} />
            <FormInput type="number" inputMode="numeric" label={COPY.howOftenWeek} {...num("howOftenWeek")} error={errors.howOftenWeek?.message} />
          </div>
          <p className="text-small text-muted-foreground">{COPY.howOftenDefault}</p>
          <p className="text-small text-muted-foreground">{COPY.howOftenNote}</p>
        </fieldset>
        <FormInput type="number" inputMode="numeric" label={COPY.greetingDelay} hint={COPY.defaultIs(page.defaults.greetingDelaySeconds)} {...num("greetingDelaySeconds")} error={errors.greetingDelaySeconds?.message} />
        <FormInput type="number" inputMode="numeric" label={COPY.botPause} hint={COPY.defaultIs(page.defaults.botPauseHours)} {...num("botPauseHours")} error={errors.botPauseHours?.message} />
        <FormInput type="number" inputMode="numeric" label={COPY.alertsPerProduct} hint={COPY.defaultIs(page.defaults.alertsPerProductPerDay)} {...num("alertsPerProductPerDay")} error={errors.alertsPerProductPerDay?.message} />
        {form.formError && <p role="alert" className="text-small text-destructive">{form.formError}</p>}
        <div className="flex flex-col gap-2 sm:flex-row">
          {form.stale ? (
            <Button type="button" variant="outline" className="min-h-11" onClick={onStale}>{MESSAGING_COPY.reload}</Button>
          ) : (
            <Button type="submit" className="min-h-11" pending={form.isSubmitting}>{form.isSubmitting ? COPY.saving : COPY.save}</Button>
          )}
          <Button type="button" variant="outline" className="min-h-11"
            onClick={() => form.reset({ ...page.defaults, version: form.getValues("version") }, { keepDefaultValues: true })}
          >
            {COPY.reset}
          </Button>
        </div>
      </form>
    </details>
  );
}
