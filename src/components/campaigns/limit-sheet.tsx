"use client";

import { useState, type ReactNode } from "react";
import { Controller } from "react-hook-form";

import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { FormInput } from "@/components/shared/forms/FormField";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/format";
import { messagingLimitSchema, type MessagingLimitInput } from "@/lib/validation/schemas/messaging.schema";
import type { MessagingPageDTO } from "@server/campaigns/campaigns.types";
import { formatCurrency } from "@server/shared/money";
import { messagingApiClient } from "./messagingApiClient";
import { MESSAGING_COPY } from "./messaging-copy";
import { useMessagingForm } from "./useMessagingForms";
import { useSendHeld } from "./useSendHeld";

const COPY = MESSAGING_COPY.limit;
/** The sheet's chips, in paise (connect-whatsapp ux.md: the same sheet). */
const CHIPS = [50_000, 100_000, 200_000, 500_000];
/** ₹99,99,999 at most, inside the schema's cap. */
const MAX_RUPEE_DIGITS = 7;

/**
 * The spending-limit sheet (ux.md journeys 1–3): chips, another amount or No limit; when sends are
 * held, it ends by asking to send them now with their price.
 */
export function LimitSheet({
  orgId,
  page,
  trigger,
  defaultOpen,
  onSaved,
  onStale,
}: {
  orgId: string;
  page: MessagingPageDTO;
  trigger: ReactNode;
  defaultOpen?: boolean;
  onSaved: (page: MessagingPageDTO) => void;
  onStale: () => void;
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const [ask, setAsk] = useState<MessagingPageDTO | null>(null);
  // The typed amount as text: clearing it chooses nothing, never No limit, which only its chip sets.
  const [other, setOther] = useState("");
  const form = useMessagingForm<MessagingLimitInput>({
    schema: messagingLimitSchema,
    defaultValues: { limitPaise: page.settings.limitSet ? page.settings.limitPaise : undefined, version: page.settings.version },
    save: (data) => messagingApiClient.saveLimit(orgId, { ...data, version: page.settings.version }),
    successMessage: COPY.saved,
    onSaved: (next) => {
      onSaved(next);
      form.reset({ limitPaise: next.settings.limitPaise, version: next.settings.version });
      if (next.spend.heldCount > 0) setAsk(next);
      else setOpen(false);
    },
  });
  const sendHeld = useSendHeld(orgId, (next) => {
    onSaved(next);
    setAsk(null);
    setOpen(false);
  });
  const chosen = form.watch("limitPaise");
  const error = form.formState.errors.limitPaise?.message ?? form.formError;

  return (
    <HandoffSheet open={open} onOpenChange={setOpen} trigger={trigger} title={COPY.title} description={COPY.help} closeLabel={COPY.close} wide={HANDOFF_WIDE.SIDE}>
      {ask ? (
        <div className="space-y-3">
          <p className="text-body">{COPY.sendHeldAsk(formatCount(ask.spend.heldCount), formatCurrency(ask.heldPaise))}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="min-h-11" onClick={() => void sendHeld.mutate()} pending={sendHeld.isLoading}>
              {sendHeld.isLoading ? COPY.sending : COPY.sendHeld}
            </Button>
            <Button variant="outline" className="min-h-11" onClick={() => { setAsk(null); setOpen(false); }}>
              {COPY.notNow}
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={form.onSubmit} className="space-y-4" noValidate>
          <div className="flex flex-wrap gap-2" role="group" aria-label={COPY.title}>
            {CHIPS.map((paise) => (
              <Button key={paise} type="button" variant={chosen === paise ? "default" : "outline"} aria-pressed={chosen === paise} className="min-h-11"
                onClick={() => {
                  setOther("");
                  form.setValue("limitPaise", paise, { shouldValidate: true });
                }}
              >
                {formatCurrency(paise)}
              </Button>
            ))}
            <Button type="button" variant={chosen === null ? "default" : "outline"} aria-pressed={chosen === null} className="min-h-11"
              onClick={() => {
                setOther("");
                form.setValue("limitPaise", null, { shouldValidate: true });
              }}
            >
              {COPY.noLimit}
            </Button>
          </div>
          <Controller
            control={form.control}
            name="limitPaise"
            render={({ field }) => (
              <FormInput
                label={COPY.other}
                inputMode="numeric"
                maxLength={MAX_RUPEE_DIGITS}
                value={other}
                // Whole rupees only, so paise stay integers (Invariant 3).
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, "").slice(0, MAX_RUPEE_DIGITS);
                  setOther(digits);
                  field.onChange(digits ? Number(digits) * 100 : undefined);
                }}
                error={error ?? undefined}
              />
            )}
          />
          {form.stale ? (
            <Button type="button" variant="outline" className="min-h-11" onClick={onStale}>
              {MESSAGING_COPY.reload}
            </Button>
          ) : (
            <Button type="submit" className="min-h-11 w-full sm:w-auto" pending={form.isSubmitting}>
              {form.isSubmitting ? COPY.saving : COPY.save}
            </Button>
          )}
        </form>
      )}
    </HandoffSheet>
  );
}
