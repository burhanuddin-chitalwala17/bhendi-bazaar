"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ResponsivePicker } from "@/components/shared/overlays/responsive-picker";
import { ROUTES } from "@server/shared/routes";
import { TEMPLATE_COPY } from "./inbox-copy";
import type { useTemplatePicker } from "./useTemplatePicker";

/** Choose a template (inbox-whatsapp ux journey 3): each approved one with its cost and its words as the buyer will read them. */
export function TemplatePicker({ orgId, picker }: { orgId: string; picker: ReturnType<typeof useTemplatePicker> }) {
  const { templates } = picker;
  return (
    <ResponsivePicker
      open={picker.open}
      onOpenChange={picker.toggle}
      title={TEMPLATE_COPY.title}
      description={TEMPLATE_COPY.description}
      className="w-96"
      trigger={
        <Button type="button" variant="outline" size="lg" className="self-start">
          {TEMPLATE_COPY.choose}
        </Button>
      }
    >
      {templates === null ? (
        <p className="text-small text-muted-foreground">{picker.loading ? TEMPLATE_COPY.loading : picker.error}</p>
      ) : templates.length === 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-small text-muted-foreground">{TEMPLATE_COPY.none}</p>
          <Button asChild variant="link" size="sm" className="self-start px-0">
            <Link href={ROUTES.org.messageTemplates(orgId)}>{TEMPLATE_COPY.add}</Link>
          </Button>
        </div>
      ) : (
        <ul className="flex max-h-96 flex-col gap-3 overflow-y-auto">
          {templates.map((t) => (
            <li key={t.id} className="flex flex-col gap-2 rounded-card border border-border p-3">
              <span className="text-caption text-muted-foreground">{TEMPLATE_COPY.price(t.pricePaise, t.category)}</span>
              <p className="whitespace-pre-line text-small">{t.preview}</p>
              <Button type="button" size="lg" className="self-end" pending={picker.send.isLoading} onClick={() => void picker.send.mutate(t).catch(() => undefined)}>
                {TEMPLATE_COPY.send(t.pricePaise)}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </ResponsivePicker>
  );
}
