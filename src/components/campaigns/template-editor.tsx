"use client";

import { useRef } from "react";
import { useFieldArray } from "react-hook-form";

import { FormInput, FormTextarea } from "@/components/shared/forms/FormField";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/format";
import type { NewTemplateBody } from "@/lib/validation/schemas/messaging.schema";
import { MESSAGE_CATEGORY, TEMPLATE_BLANK, TEMPLATE_LANGUAGE } from "@server/campaigns/campaigns.types";
import { MAX_BUTTONS } from "@server/campaigns/templates";
import { MESSAGING_COPY } from "./messaging-copy";
import { fillSample } from "./messaging-view";
import { useTemplateEditor } from "./useTemplateEditor";

const COPY = MESSAGING_COPY.editor;
/** The blanks the editor offers as chips (ux.md journey 6). */
const CHIPS = [TEMPLATE_BLANK.CUSTOMER_NAME, TEMPLATE_BLANK.PRODUCT, TEMPLATE_BLANK.PRICE, TEMPLATE_BLANK.SHOP_NAME, TEMPLATE_BLANK.PRODUCT_LINK];

/** The template editor (ux.md journey 6): full page, the WhatsApp preview beside it from `lg:`. */
export function TemplateEditor({ orgId, initial }: { orgId: string; initial: NewTemplateBody }) {
  const form = useTemplateEditor(orgId, initial);
  const buttons = useFieldArray({ control: form.control, name: "buttons" });
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const values = form.watch();
  const errors = form.formState.errors;
  const bodyField = form.register("body");

  const insertBlank = (blank: string) => {
    const el = bodyRef.current;
    const text = values.body ?? "";
    const at = el ? el.selectionStart : text.length;
    form.setValue("body", `${text.slice(0, at)}{{${blank}}}${text.slice(at)}`, { shouldDirty: true, shouldValidate: true });
    el?.focus();
  };

  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <FormInput label={COPY.name} hint={COPY.nameHint} {...form.register("title")} error={errors.title?.message} />
        <fieldset className="space-y-2">
          <legend className="text-small font-medium">{COPY.language}</legend>
          <div className="flex gap-2" role="tablist">
            {Object.values(TEMPLATE_LANGUAGE).map((lang) => (
              <Button key={lang} type="button" role="tab" aria-selected={values.language === lang} variant={values.language === lang ? "default" : "outline"} className="min-h-11"
                onClick={() => form.setValue("language", lang, { shouldDirty: true })}
              >
                {MESSAGING_COPY.templates.language[lang]}
              </Button>
            ))}
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-small font-medium">{COPY.category}</legend>
          {Object.values(MESSAGE_CATEGORY).map((cat) => (
            <Button key={cat} type="button" variant={values.category === cat ? "default" : "outline"} aria-pressed={values.category === cat}
              className="h-auto min-h-11 w-full flex-col items-start whitespace-normal text-left"
              onClick={() => form.setValue("category", cat, { shouldDirty: true })}
            >
              <span className="font-medium">{COPY.categories[cat].label}</span>
              <span className="text-small font-normal">{COPY.categories[cat].help}</span>
            </Button>
          ))}
          <p className="text-small text-muted-foreground">{COPY.categoryNote}</p>
        </fieldset>
        <FormInput label={COPY.header} {...form.register("header", { setValueAs: (v: string) => (v ? v : null) })} error={errors.header?.message} />
        <FormTextarea
          label={COPY.body}
          rows={6}
          hint={COPY.bodyHint(formatCount((values.body ?? "").length))}
          {...bodyField}
          ref={(el) => {
            bodyField.ref(el);
            bodyRef.current = el;
          }}
          error={errors.body?.message}
        />
        <div className="space-y-2">
          <p className="text-small font-medium">{COPY.blanks}</p>
          <div className="flex flex-wrap gap-2">
            {CHIPS.map((blank) => (
              <Button key={blank} type="button" variant="outline" size="sm" className="min-h-11" onClick={() => insertBlank(blank)}>
                {COPY.blank[blank]}
              </Button>
            ))}
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-small font-medium">{COPY.buttons}</legend>
          {buttons.fields.map((field, i) => (
            <div key={field.id} className="space-y-2 rounded-card border border-border p-3">
              <FormInput label={COPY.buttonText} {...form.register(`buttons.${i}.text`)} error={errors.buttons?.[i]?.text?.message} />
              {field.kind === "URL" && (
                <FormInput label={COPY.buttonUrl} type="url" {...form.register(`buttons.${i}.url` as const)} error={(errors.buttons?.[i] as { url?: { message?: string } } | undefined)?.url?.message} />
              )}
              <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => buttons.remove(i)}>
                {COPY.removeButton}
              </Button>
            </div>
          ))}
          {buttons.fields.length < MAX_BUTTONS && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => buttons.append({ kind: "QUICK_REPLY", text: "" })}>{COPY.addReply}</Button>
              <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => buttons.append({ kind: "URL", text: "", url: "https://" })}>{COPY.addLink}</Button>
            </div>
          )}
          {errors.buttons?.message && <p className="text-small text-destructive">{errors.buttons.message}</p>}
        </fieldset>
        {form.formError && <p role="alert" className="text-small text-destructive">{form.formError}</p>}
        <Button type="submit" className="min-h-11 w-full sm:w-auto" pending={form.isSubmitting}>
          {form.isSubmitting ? (form.slow ? COPY.stillSubmitting : COPY.submittingNow) : COPY.submit}
        </Button>
      </div>
      <aside className="space-y-2" aria-label={COPY.preview}>
        <p className="text-small font-medium">{COPY.preview}</p>
        <div className="space-y-1 rounded-card bg-muted p-3">
          <div className="space-y-1 rounded-card bg-card p-3 shadow-raised">
            {values.header && <p className="font-semibold">{values.header}</p>}
            <p className="whitespace-pre-wrap break-words text-small">{fillSample(values.body ?? "")}</p>
            {values.category === MESSAGE_CATEGORY.MARKETING && <p className="text-small text-muted-foreground">{COPY.stopFooter}</p>}
          </div>
          {(values.buttons ?? []).map((b, i) => (
            <p key={i} className="rounded-card bg-card p-2 text-center text-small text-primary">{b.text}</p>
          ))}
        </div>
      </aside>
    </form>
  );
}
