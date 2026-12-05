"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { FormInput, FormSelect } from "@/components/shared/forms/FormField";
import type { ContactListDTO } from "@server/audience/contact-list.types";
import type { CampaignDTO, CampaignProductDTO } from "@server/campaigns/campaign.types";
import { hasProducts } from "@server/campaigns/templates";
import type { TemplateDTO } from "@server/campaigns/campaigns.types";
import { CampaignProducts } from "./campaign-products";
import { CampaignReviewSheet } from "./campaign-review-sheet";
import { fromLocalInput, ownBlanks, previewOf, toLocalInput } from "./campaign-view";
import { CAMPAIGNS_UI_COPY } from "./campaigns-copy";
import { useCampaignDraft } from "./useCampaignDraft";

interface CampaignEditorProps {
  orgId: string;
  campaign: CampaignDTO | null;
  templates: TemplateDTO[];
  lists: ContactListDTO[];
  products: CampaignProductDTO[];
}

/** One page, not a wizard (ux.md): Message · Products · Who · When, then Review. Preview beside the form from `lg:`. */
export function CampaignEditor({ orgId, campaign, templates, lists, products }: CampaignEditorProps) {
  const [reviewing, setReviewing] = useState(false);
  const { form, saved, submitAs } = useCampaignDraft(orgId, campaign, () => setReviewing(true));
  const { register, watch, setValue, setError, formState } = form;
  const errors = formState.errors;
  const templateId = watch("templateId");
  const listId = watch("listId");
  const values = watch("values") ?? {};
  const productIds = watch("productIds") ?? [];
  const scheduledAt = watch("scheduledAt");
  const [later, setLater] = useState(scheduledAt !== null);
  const template = templates.find((t) => t.id === templateId) ?? null;
  const list = lists.find((l) => l.id === listId) ?? null;
  const preview = template ? previewOf(template.content.body, values, CAMPAIGNS_UI_COPY.sampleShop, CAMPAIGNS_UI_COPY.sampleName) : "";
  const choose = (value: string) => (value === "" ? null : value);

  return (
    <form
      onSubmit={(e) => {
        // "Pick a time" with none picked would otherwise go now.
        if (later && !scheduledAt) {
          e.preventDefault();
          setError("scheduledAt", { message: CAMPAIGNS_UI_COPY.noTime });
          return;
        }
        void form.onSubmit(e);
      }}
      noValidate className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        <FormInput label={CAMPAIGNS_UI_COPY.name} placeholder={CAMPAIGNS_UI_COPY.namePlaceholder} error={errors.name?.message} {...register("name")} />

        <section className="space-y-3">
          <SectionHeader title={CAMPAIGNS_UI_COPY.sections.message} />
          <FormSelect
            label={CAMPAIGNS_UI_COPY.template}
            error={errors.templateId?.message}
            {...register("templateId", { setValueAs: choose })}
          >
            <option value="">{CAMPAIGNS_UI_COPY.pickTemplate}</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </FormSelect>
          {template &&
            ownBlanks(template.content.body).map((blank) => (
              <FormInput key={blank} label={CAMPAIGNS_UI_COPY.blank(blank)} error={errors.values?.[blank]?.message} {...register(`values.${blank}`)} />
            ))}
        </section>

        <section className="space-y-3">
          <SectionHeader title={CAMPAIGNS_UI_COPY.sections.products} />
          {/* Shown while products are picked too, so a switch to a message without the button can take them off. */}
          {(template && hasProducts(template.content)) || productIds.length > 0 ? (
            <CampaignProducts orgId={orgId} products={products} value={productIds} onChange={(next) => setValue("productIds", next, { shouldDirty: true })} error={errors.productIds?.message} />
          ) : (
            <p className="text-small text-muted-foreground">{CAMPAIGNS_UI_COPY.productsNeedMessage}</p>
          )}
        </section>

        <section className="space-y-3">
          <SectionHeader title={CAMPAIGNS_UI_COPY.sections.who} />
          <FormSelect label={CAMPAIGNS_UI_COPY.list} error={errors.listId?.message} {...register("listId", { setValueAs: choose })}>
            <option value="">{CAMPAIGNS_UI_COPY.pickList}</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </FormSelect>
          {list && <p className="text-small text-muted-foreground tabular-nums">{CAMPAIGNS_UI_COPY.inList(list.optedIn)}</p>}
        </section>

        <section className="space-y-3">
          <SectionHeader title={CAMPAIGNS_UI_COPY.sections.when} />
          <Select
            aria-label={CAMPAIGNS_UI_COPY.sections.when}
            value={later ? "later" : "now"}
            onChange={(e) => {
              const next = e.target.value === "later";
              setLater(next);
              if (!next) setValue("scheduledAt", null, { shouldDirty: true });
            }}
          >
            <option value="now">{CAMPAIGNS_UI_COPY.now}</option>
            <option value="later">{CAMPAIGNS_UI_COPY.later}</option>
          </Select>
          {later && (
            <div className="space-y-1">
              <Label htmlFor="campaign-at">{CAMPAIGNS_UI_COPY.at}</Label>
              <Input
                id="campaign-at"
                type="datetime-local"
                defaultValue={toLocalInput(scheduledAt ? new Date(scheduledAt).toISOString() : null)}
                onChange={(e) => setValue("scheduledAt", fromLocalInput(e.target.value), { shouldDirty: true })}
              />
              {errors.scheduledAt?.message && (
                <p role="alert" className="text-small text-destructive">
                  {errors.scheduledAt.message}
                </p>
              )}
            </div>
          )}
        </section>

        {form.formError && (
          <p role="alert" className="text-small text-destructive">
            {form.formError}
          </p>
        )}
        <div className="flex flex-col gap-2 md:flex-row-reverse">
          <CampaignReviewSheet
            orgId={orgId}
            open={reviewing}
            onClose={() => setReviewing(false)}
            campaign={saved}
            trigger={
              <Button type="submit" size="lg" pending={form.isSubmitting} onClick={submitAs("review")}>
                {CAMPAIGNS_UI_COPY.sections.review}
              </Button>
            }
          />
          <Button type="submit" variant="outline" size="lg" pending={form.isSubmitting} onClick={submitAs("save")}>
            {form.isSubmitting ? CAMPAIGNS_UI_COPY.saving : CAMPAIGNS_UI_COPY.saveDraft}
          </Button>
        </div>
      </div>

      {template && (
        <Card className="h-fit space-y-2 p-4">
          <p className="text-label uppercase text-muted-foreground">{CAMPAIGNS_UI_COPY.preview}</p>
          {template.content.header && <p className="font-semibold">{template.content.header}</p>}
          <p className="whitespace-pre-wrap text-body">{preview}</p>
          {template.content.footer && <p className="text-small text-muted-foreground">{template.content.footer}</p>}
        </Card>
      )}
    </form>
  );
}
