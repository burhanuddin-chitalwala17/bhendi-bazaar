"use client";

import type { BrandDto } from "@server/catalog/brand.types";
import { useEffect, useRef, type ReactNode } from "react";
import { ActionBar } from "@/components/shared/action-bar";
import { Button } from "@/components/ui/button";
import type { ProductMediaInput } from "@server/catalog/media";
import type { ProductTypeRecord } from "@server/listing/product-type.types";
import type { OrgSummary } from "@/domain/org";
import type { ProductDetails } from "@/components/product/console/types";
import { BuyerPreview } from "./BuyerPreview";
import type { LocationOption } from "./ProductOrgShippingFields";
import { ProductSections, ReviewReadiness, type ProductForm, type ProductSectionsProps } from "./ProductSections";
import { StepTabs } from "./StepTabs";
import { useProductSections } from "./useProductSections";
import { useProductSteps } from "./useProductSteps";
import { useStepProblems } from "./useStepProblems";
import { FIELD_LABEL, FIELD_STEP, PRODUCT_STEPS, formFieldsIn, sectionFromLink, stepLine, thingsToFix, type ProductStepKey } from "./product-steps";
import { PRODUCT_EDIT_OVERVIEW_COPY, PRODUCT_EDIT_OVERVIEW_SAVE_COPY } from "./product-copy";
import { AssistReview } from "./AssistReview";
import { PreviewPanel, ReadyPreview } from "./ReadyPreview";
import { useEditPreview } from "./useEditPreview";
import { SellPlaces } from "@/components/channel/SellPlaces";
import { PREVIEW_COPY, READY_CARD_COPY } from "@/components/channel/sell-places-copy";
import { ROUTES } from "@server/shared/routes";
import type { AssistFlow } from "./useAssistFlow";

interface ProductEditOverviewProps {
  form: ProductForm;
  product: ProductDetails;
  categories: ProductSectionsProps["categories"];
  productTypes: ProductTypeRecord[];
  listingValues: ProductSectionsProps["listingValues"];
  origins: Partial<Record<string, string>>;
  families: Array<{ id: string; name: string }>;
  /** The shop's brands, for the Brand picker; what Amazon's brand complaints point at (marketplace-publish Q24). */
  brands?: BrandDto[];
  /** The shop's own country of origin, for a product whose brand names none (A4). */
  shopCountry?: string | null;
  orgs?: OrgSummary[];
  locations: LocationOption[];
  onLocationAdded?: (location: LocationOption) => void;
  uploadEndpoints?: ProductSectionsProps["uploadEndpoints"];
  sellsElsewhere: boolean;
  /** The kept-draft line (D9), above the tabs. */
  draft?: ReactNode;
  /** "{Who} changed this product {when}…" or "2 sold while you were editing…" (D8). */
  conflict: string | null;
  /** Fields re-applied over the latest product after a refusal, marked on their tabs (R9). */
  kept: ReadonlySet<string>;
  /** The save's words; the team's reads "Save for shop" (ux.md copy deck, Admin). */
  saveLabel?: string;
  /** "Write it for me" on a product on sale: fills the form only; Save sends it (ai-listing-assist Q9). */
  assist?: AssistFlow;
  /** The team acts for the shop: its routes and no shop-only links in the places list. */
  team?: boolean;
}

/**
 * Editing a product: the same breadcrumb page, pinned section tabs and pinned bar as a new one, with one
 * "Save changes" for the whole product (product-form R7; smooth-listing R12). The tabs are free to move
 * between, the sections stay mounted so an upload survives a move, and Details is not a tab for a category
 * with no product type.
 */
export function ProductEditOverview({
  form,
  product,
  categories,
  productTypes,
  listingValues,
  origins,
  families,
  brands,
  shopCountry = null,
  orgs,
  locations,
  onLocationAdded,
  uploadEndpoints,
  sellsElsewhere,
  draft,
  conflict,
  kept,
  saveLabel = PRODUCT_EDIT_OVERVIEW_SAVE_COPY.save,
  assist,
  team = false,
}: ProductEditOverviewProps) {
  const steps = useProductSteps();
  const {
    watch,
    formError,
    clearFormError,
    formState: { errors, isSubmitting, submitCount },
  } = form;
  const { productType, hints, readiness, categoryChange } = useProductSections(form, categories, productTypes, sellsElsewhere, steps.current);
  const { problems, status, marks, errorTotal, shown } = useStepProblems(form, steps, productType);

  // A link may open one tab and its field, e.g. "Choose a brand" → More options (marketplace-publish Q24).
  const { start } = steps;
  useEffect(() => {
    // After mount, so the server's render and the first client render agree.
    const section = sectionFromLink(window.location.search, window.location.hash);
    if (!section) return;
    start(section);
    const field = window.location.hash.slice(1);
    if (field) requestAnimationFrame(() => document.getElementById(field)?.scrollIntoView({ block: "center" }));
  }, [start]);

  // A ref, not isSubmitting: two taps inside one render would both read the old state (A8).
  const saving = useRef(false);
  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    try {
      await form.onSubmit();
    } catch {
      // Handled below: the errors are not in this render's formState yet.
    } finally {
      saving.current = false;
    }
  };

  // After each save attempt, open the tab holding the first problem — client rules and a server refusal
  // on a field alike. Keyed on the attempt, so typing a fix never pulls the shop to another tab. Review
  // holds no field, so it is never where an error is sent.
  const handled = useRef(0);
  const { showFirstError } = steps;
  useEffect(() => {
    if (submitCount === handled.current || isSubmitting) return;
    if (Object.keys(errors).length === 0) return;
    handled.current = submitCount;
    showFirstError(errors, ["review"]);
  }, [submitCount, isSubmitting, errors, showFirstError]);

  const orgId = orgs?.[0]?.id ?? "";
  const editPreview = useEditPreview({ orgId, productId: product.id, team, values: () => form.getValues(), dirty: form.formState.isDirty });

  const current = steps.current;
  const keptHere = formFieldsIn(kept).filter((field) => FIELD_STEP[field] === current);
  const stepLabel = steps.visible[steps.index]?.label ?? "";
  const preview = (
    <BuyerPreview
      name={watch("name") ?? ""}
      description={watch("description") ?? ""}
      price={Number(watch("price"))}
      salePrice={watch("salePrice") as number | undefined}
      media={(watch("media") ?? []) as ProductMediaInput[]}
      keyFeatures={(watch("keyFeatures") ?? []) as string[]}
    />
  );

  const places = (
    <SellPlaces
      readOnly
      state={editPreview.state}
      ticks={editPreview.ticks}
      orgId={orgId}
      productId={product.id}
      productName={watch("name") ?? ""}
      onSale
      team={team}
      chatHref={team ? ROUTES.admin.productChat(product.id) : ROUTES.org.productChat(orgId, product.id)}
    />
  );
  const previewNote = editPreview.unsaved ? PREVIEW_COPY.notSavedYet : null;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        // React bubbles a portalled dialog's submit (the location form) up to here; it is not ours.
        if (event.target !== event.currentTarget) return;
        void save();
      }}
      className="flex min-h-stepform flex-col gap-4"
      noValidate
    >
      {draft}
      {conflict && (
        <p role="status" className="rounded-card border border-warning/40 bg-warning/10 p-3 text-sm text-foreground">
          {conflict}
        </p>
      )}

      {/* Pinned under the page bar on every form factor; only the section below scrolls. */}
      <StepTabs steps={steps.visible} current={current} marks={marks} onSelect={steps.goTo} />

      <div className="md:grid md:grid-cols-4 md:gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 md:col-span-3 lg:col-span-6">
          <div>
            <h2 data-testid="step-title" className="text-lg font-semibold text-foreground">
              {stepLabel}
            </h2>
            {keptHere.length > 0 && (
              <p className="text-small text-primary">
                {PRODUCT_EDIT_OVERVIEW_COPY.changeKept(keptHere.map((field) => FIELD_LABEL[field]).join(", "))}
              </p>
            )}
          </div>

          {/* Every section stays mounted, so an upload or the crop sheet survives a move (ux "Slow"). */}
          <ProductSections
            form={form}
            current={current}
            categories={categories}
            productTypes={productTypes}
            listingValues={listingValues}
            origins={origins}
            families={families}
            brands={brands}
            shopCountry={shopCountry}
            orgs={orgs}
            locations={locations}
            onLocationAdded={onLocationAdded}
            uploadEndpoints={uploadEndpoints}
            savedMedia={product.media}
            photoRequired={status.photos === "todo"}
            categoryChange={categoryChange}
            hints={hints}
            assist={assist}
            onStep={steps.goTo}
            onUploading={assist?.setManagerBusy}
          />
          <section hidden={current !== "review"} className="space-y-4">
            <p className="text-sm text-muted-foreground">{PRODUCT_EDIT_OVERVIEW_COPY.thisIsHowBuyersWill}</p>
            <div className="lg:hidden">{preview}</div>
            <Button type="button" variant="outline" className="min-h-11 lg:hidden" onClick={editPreview.show}>{READY_CARD_COPY.preview}</Button>
            {assist && <AssistReview assist={assist} categoryId={watch("categoryId")} values={watch()} onStep={steps.goTo} />}
            <ReviewReadiness
              hints={hints}
              checking={readiness.loading}
              storeReady={problems.length === 0}
              onOpenDetails={() => steps.goTo("details")}
            />
            {current === "review" && problems.length > 0 && (
              <ul className="space-y-2" aria-label={PRODUCT_EDIT_OVERVIEW_COPY.stillToFix}>
                {problems.map((problem) => (
                  <li key={`${problem.path}-${problem.message}`}>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-auto w-full justify-start whitespace-normal py-2 text-left"
                      onClick={() => steps.goTo(problem.step)}
                    >
                      <span className="text-muted-foreground">{PRODUCT_STEPS.find((step) => step.key === problem.step)?.label}:</span>{" "}
                      <span className="text-destructive">{problem.message}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {formError && (
            <div role="alert" className="flex flex-col gap-2 rounded-card border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between">
              <span>{formError}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  clearFormError();
                  void save();
                }}
              >
                {PRODUCT_EDIT_OVERVIEW_COPY.tryAgain}
              </Button>
            </div>
          )}
        </div>

        <PreviewPanel label={PRODUCT_EDIT_OVERVIEW_COPY.buyerPreview} className="lg:col-span-4" clearsTabs preview={preview} places={places} note={previewNote} unchecked={0} />
      </div>

      {/* Pinned on every form factor, above the phone tab bar; the same bar for every tab. */}
      <ActionBar
        pinned
        dock="tabbar"
        className="-mx-4 mt-auto md:-mx-8"
        status={
          errorTotal > 0 && (current === "review" || submitCount > 0) ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full justify-between text-destructive"
              onClick={() => steps.showFirstError(errors, ["review"])}
            >
              <span>{thingsToFix(errorTotal)} · {PRODUCT_EDIT_OVERVIEW_COPY.show}</span>
            </Button>
          ) : (
            <span aria-live="polite">{stepLine(current as ProductStepKey, problems, shown)}</span>
          )
        }
      >
        <Button type="button" pending={isSubmitting} onClick={() => void save()}>
          {isSubmitting ? PRODUCT_EDIT_OVERVIEW_COPY.saving : saveLabel}
        </Button>
      </ActionBar>
      <ReadyPreview
        open={editPreview.open}
        onClose={editPreview.close}
        onEdit={editPreview.close}
        preview={preview}
        note={previewNote}
        unchecked={0}
        places={places}
      />
    </form>
  );
}
