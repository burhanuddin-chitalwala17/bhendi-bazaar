// components/shared/forms/product/index.tsx

import type { BrandDto } from "@server/catalog/brand.types";
import type { UploadEndpoints } from "@/lib/image/upload-endpoints";
import { resolveShotList } from "@server/catalog/shot-list";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Icon } from "@/components/ui/icon";
import { toast } from "sonner";
import { useServerForm } from "@/hooks/core/useServerForm";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { FormController } from "../FormField";
import { ProductMediaManager } from "@/components/product/product-media-manager";
import { ProductBasicFields } from "./ProductBasicFields";
import { ProductPricingFields } from "./ProductPricingFields";
import { ProductInventoryFields } from "./ProductInventoryFields";
import { ProductFactFields } from "./ProductFactFields";
import type { ProductTypeRecord } from "@server/listing/product-type.types";
import { ProductFlagsFields } from "./ProductFlagsFields";
import {
  ProductOrgShippingFields,
  type LocationOption,
} from "./ProductOrgShippingFields";
import type {
  ProductFormInput,
  ProductDetails,
} from "@/components/product/console/types";
import { dirtyValues, editDraftKey, useFormPersist } from "@/hooks/forms/useFormPersist";
import { ProductStepsForm } from "./ProductStepsForm";
import { useProductSteps } from "./useProductSteps";
import { productFormSchema, teamProductFormSchema } from "@/lib/validation/schemas/product.schema";
import { TeamBanner } from "./TeamBanner";
import { resolveProductType } from "@server/listing/product-type";
import { keepAsked } from "./category-change";
import {
  youtubePosterUrl,
  type ProductMediaInput,
} from "@server/catalog/media";
import type { OrgSummary } from "@/domain/org";
import type { ProductCopySource } from "@server/catalog/admin.product.types";
import { productDefaults } from "./product-defaults";
import { ProductEditOverview } from "./ProductEditOverview";
import { DraftNotice } from "./DraftNotice";
import { LeaveSheet } from "./LeaveSheet";
import { useLeaveGuard } from "./useLeaveGuard";
import { useEditRebase, type RebaseListener } from "./useEditRebase";
import { useDraftForm } from "./useDraftForm";
import { marksOfProduct, useAssistFlow } from "./useAssistFlow";
import { useSuggestionMarks } from "./useSuggestionMarks";
import { SUGGESTION_FIELDS } from "@server/catalog/suggestion-marks.types";
import type { SoldProduct } from "./usePutOnSale";
import { useProducts } from "@/components/product/console/useProducts";
import { useProductsBasePath } from "@/components/product/console/useProductsBasePath";
import { FieldMarksContext } from "@/components/shared/FieldMarks";
import { DRAFT_NOTICE_COPY_V2 } from "./draft-copy";
import { AlmostThereSheet, OfflineSaleSheet } from "./AlmostThereSheet";
import { PhotoTiles } from "./PhotoTiles";
import { DRAFT_GONE } from "./useDraftAutosave";
import { SALE_FAILURE } from "./usePutOnSale";
import { openingStep, missingNow } from "./draft-payload";
import type { ProductFormProps } from "./product-form-props";
import { DRAFT_MAX_AGE_MS, seenVersionOf } from "./edit-overview";
import { formFieldsIn, leaveBody, stepsOf } from "./product-steps";
import { INDEX_COPY } from "./product-copy";
import { PRODUCT_FORM_SAVE_COPY } from "@/components/shared/forms/product/product-copy";
export function ProductForm({
  product,
  copySource,
  categories,
  orgs,
  locations: offeredLocations = [],
  onSubmit,
  onCancel,
  readOnly = false,
  uploadEndpoints,
  productTypes = [],
  listingValues = {},
  factOrigins,
  families = [],
  brands = [],
  shopCountry = null,
  copyFrom,
  sellsElsewhere = false,
  team,
  returnTo,
  onSold,
}: ProductFormProps) {
  const isDraft = !!product?.isDraft;
  // An existing product on sale is edited; a new product, and a draft, are the five steps and save as they go (listing-drafts D17).
  const isEdit = !!product && !isDraft;
  const stepped = !isEdit && !readOnly;
  const overview = isEdit && !readOnly;
  const stepsAt = useMemo(
    () => (isDraft && product ? openingStep(product.draftStep, missingNow(productDefaults(product, null, orgs, []) as ProductFormInput, product.stockLocations.length > 0)) : "photos"),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- where it opens is read once
    [],
  );
  const steps = useProductSteps(stepsAt);
  const [created, setCreated] = useState<SoldProduct | null>(null);

  /**
   * Which level supplied each stored answer, in the words a shop would use — "from your brand".
   * Only values the shop did *not* type get one: an answer marked as the product's own is the
   * shop's, and saying where it came from would be saying "from yourself".
   */
  const origins = useMemo(() => {
    const stored = { ...(product?.facts ?? {}), ...(product?.measurements ?? {}) };
    const words: Record<string, string> = { family: "family", brand: "brand", defaults: "defaults" };
    // A marketplace's answer reads "from your Amazon listing" (marketplace-facts Q7).
    const listing = (entry: { source?: { channel: string } }) =>
      entry.source ? `${entry.source.channel.charAt(0).toUpperCase()}${entry.source.channel.slice(1)} listing` : "marketplace listing";
    return Object.fromEntries(
      Object.entries(stored)
        .filter(([, entry]) => entry.origin !== "product")
        .map(([key, entry]) => [key, entry.origin === "marketplace" ? listing(entry) : (words[entry.origin] ?? entry.origin)]),
    );
  }, [product]);
  const copy = isEdit ? null : (copySource ?? null);
  // A restored draft would overwrite the copied fields on mount, so a copy is not
  // draft-persisted — and must not clear a blank-form draft the org left behind.
  // An edit keeps a draft too, per product (D9); read-only keeps nothing.
  // Nor is the team's: one device adds for many shops, and a draft would carry one shop's work to the next.
  // A draft is kept by the server and the device's queue (D17): the whole-form copy is for a product on sale only.
  const persistDraft = !readOnly && !team && isEdit;

  // One row per offered location, prefilled from the product's existing rows. A
  // location the product never stocked shows 0; zero rows are dropped on write.
  const stockByLocation = new Map(
    (product?.stockLocations ?? []).map((row) => [
      row.orgAddressId,
      row.quantity,
    ]),
  );
  // Locations can grow while the form is open: the org adds one from here rather than leaving
  // a half-filled product to visit another page (stock-locations R1, org-profile R7).
  const [locations, setLocations] = useState<LocationOption[]>(offeredLocations);
  const addLocation = (location: LocationOption) =>
    setLocations((current) => (current.some((l) => l.id === location.id) ? current : [...current, location]));

  const locationIdList = locations.map((location) => location.id);
  const defaultsOf = (latest: ProductDetails | undefined) => ({
    ...productDefaults(latest, copy, orgs, locationIdList),
    // A reason is one save's, never carried into the next (Q22).
    ...(team ? { reason: "" } : {}),
  });
  // The version the next save claims it saw: the product's, or a restored draft's (D6, D9).
  const versionRef = useRef(product?.version ?? 0);

  // Client validation and server error routing both come from this one call:
  // field-attributed server errors land on their fields with no code here.
  const marksRef = useRef<ReturnType<typeof useSuggestionMarks> | null>(null);
  const form = useServerForm<ProductFormInput>({
    // The team's save requires a reason the shop will read (Q22); the shop's never asks for one.
    schema: team ? teamProductFormSchema : productFormSchema,
    // Answers for a category the shop moved away from stay in the form until here (D5), and are
    // dropped before validation, so a field no longer on screen can never block the save. An edit
    // that keeps its category drops nothing: its stored answers are not this form's to discard.
    prepare: (data) => {
      if (isEdit && data.categoryId === product?.category?.id) return data;
      const key = resolveProductType(data.categoryId, categories ?? []);
      return keepAsked(data, productTypes.find((type) => type.key === key) ?? null);
    },
    // An edit names the version it was opened at; a refusal for a product that moved on is rebased (D8).
    submit: async (data) => {
      // A new product and a draft save as they go (useDraftForm); only a product on sale is submitted.
      if (!isEdit) return undefined;
      try {
        // A save of a product on sale carries the marks still held: the server checks them, counts the outcome and clears them (D15, D17).
        const held = marksRef.current?.forSave(SUGGESTION_FIELDS) ?? {};
        return await onSubmit({ ...data, seenVersion: versionRef.current, ...(Object.keys(held).length > 0 ? { suggestionMarks: held } : {}) });
      } catch (error) {
        rebaser.refused(error, data, Object.keys(dirtyValues(form.formState.dirtyFields as Record<string, unknown>, data as unknown as Record<string, unknown>)));
        throw error;
      }
    },
    // Deferred: clearSaved is declared below. Without this the saved draft
    // prefills the next "new product" with the one just created.
    onSuccess: (result) => {
      if (persistDraft) clearSaved();
      if (overview) {
        rebaser.saved(result);
        toast.success(team ? `Saved. ${team.shopName} will see what changed.` : "Saved. Live on your store now.");
        if (returnTo) guard.leaveTo(returnTo);
      }
    },
    // The stepped create opens the step holding the first problem (ProductStepsForm), not a banner (D2).
    onInvalid: stepped || overview ? () => {} : undefined,
    fallbackMessage: team
      ? PRODUCT_FORM_SAVE_COPY.failed
      : stepped
      ? PRODUCT_FORM_SAVE_COPY.failedNew
      : overview
        ? PRODUCT_FORM_SAVE_COPY.failedEdit
        : undefined,
    // The stepped form and the overview show the failure inline with "Try again"; a toast would say it twice.
    toastErrors: !stepped && !overview,
    defaultValues: defaultsOf(product),
  });
  const {
    register,
    onSubmit: handleFormSubmit,
    formError,
    watch,
    setValue,
    getValues,
    control,
    formState: { errors, isDirty, dirtyFields },
  } = form;
  const listen = useRef<RebaseListener>({});
  const rebaser = useEditRebase(form, product, defaultsOf, versionRef, listen);

  // form persist
  // Location rows are never draft-persisted: a draft saved while the org had no
  // locations restores an empty array over the fresh rows, and the hidden
  // orgAddressId can then fail validation invisibly (the submit "does nothing").
  // Stock is never kept either on edit: a typed quantity from days ago would undo the sales since.
  const draft = useFormPersist(product ? editDraftKey(product.id) : "product-creation-form-draft", form, {
    excludeFields: ["stockLocations"],
    enabled: persistDraft,
    maxAgeMs: DRAFT_MAX_AGE_MS,
    onlyWhenDirty: true,
    // An edit keeps only what was typed: a whole-form draft would undo another editor's save (D9).
    dirtyOnly: isEdit,
    meta: () => (isEdit ? { seenVersion: versionRef.current } : undefined),
  });
  const { clearSaved } = draft;
  // A restored edit draft is compared at the version it was typed against, so a save over a
  // product that moved on since is refused and rebased, not written over it (D9).
  const takeDraftVersion = (meta: unknown) => {
    const seen = seenVersionOf(meta);
    if (isEdit && seen !== null) versionRef.current = seen;
  };
  useEffect(() => {
    if (draft.found && !draft.found.stale) takeDraftVersion(draft.found.meta);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the draft is found
  }, [draft.found?.savedAt]);
  const discardDraft = () => {
    clearSaved();
    form.reset(defaultsOf(product));
    syncStockRows();
    versionRef.current = product?.version ?? 0;
  };
  const draftNotice = team ? (
    <TeamBanner shopName={team.shopName} register={register} errors={errors} />
  ) : persistDraft ? (
    <DraftNotice
      found={draft.found}
      onDiscard={discardDraft}
      onUse={() => {
        draft.restore();
        takeDraftVersion(draft.found?.meta);
      }}
    />
  ) : null;

  // "Leave without saving?" on every way off a form holding changes (R8, D10).
  const guard = useLeaveGuard(!readOnly && overview && isDirty && !created);
  const leaveSheet = (
    <LeaveSheet
      open={guard.pending}
      body={leaveBody(stepsOf(formFieldsIn(Object.keys(dirtyFields))))}
      onStay={guard.stay}
      onLeave={() => {
        if (persistDraft) clearSaved();
        guard.leave();
      }}
    />
  );

  // Cancelling a create abandons it: the next "new product" starts blank.
  // Reset first — it fires watch — then clear, which cancels that queued save.
  const handleCancel = () => {
    if (persistDraft) {
      form.reset();
      clearSaved();
    }
    onCancel();
  };

  // Belt to the exclusion above: whatever restored or reset the form, the rows
  // always mirror the offered locations — typed quantities kept, ids re-asserted.
  const locationIds = locations.map((location) => location.id).join(",");
  const syncStockRows = () => {
    const current = getValues("stockLocations") ?? [];
    const typed = new Map(
      current
        .filter((row) => row && row.orgAddressId)
        .map((row) => [row.orgAddressId, row.quantity]),
    );
    setValue(
      "stockLocations",
      locations.map((location) => ({
        orgAddressId: location.id,
        quantity:
          Number(
            typed.get(location.id) ?? stockByLocation.get(location.id) ?? 0,
          ) || 0,
        seenQuantity: stockByLocation.get(location.id),
      })),
    );
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(syncStockRows, [locationIds]);

  const base = useProductsBasePath();
  const { api } = useProducts();
  const productsHome = base;
  const orgId = orgs?.[0]?.id ?? "";
  const marks = useSuggestionMarks(form, marksOfProduct(product));
  marksRef.current = marks;
  const drafting = useDraftForm({
    form: form as never,
    api,
    enabled: stepped,
    product,
    orgId,
    orgCode: orgs?.[0]?.code,
    opened: defaultsOf(product),
    versionRef,
    listen,
    rebaser,
    step: steps.current,
    goToStep: steps.goTo,
    productType: resolveProductType(watch("categoryId"), categories ?? []) ? (productTypes.find((type) => type.key === resolveProductType(watch("categoryId"), categories ?? [])) ?? null) : null,
    copyFromId: copy?.id,
    team,
    uploadEndpoints,
    marksFor: marks.forSave,
    base: productsHome,
    onSold: (sold) => {
      setCreated(sold);
      onSold?.(sold);
    },
  });

  // "Write it for me" fills this form: a draft saves as it goes, a product on sale is filled here and Save sends it (Q9).
  const assist = useAssistFlow({
    form: form as never,
    autosave: drafting.autosave,
    marks,
    orgId,
    team: !!team,
    online: drafting.online,
    onSale: isEdit,
    enabled: !readOnly,
    product,
    waitingTiles: {
      uploading: drafting.photos.tiles.filter((tile) => tile.status === "uploading").length,
      failed: drafting.photos.tiles.filter((tile) => tile.status === "failed").length,
    },
    step: steps.current,
    goToStep: steps.goTo,
    stockRecorded: () => drafting.stockTouched() || (product?.stockLocations.length ?? 0) > 0,
    canCreate: drafting.reasonGiven,
    askForReason: drafting.askForReason,
  });

  if (overview) {
    return (
      <>
        <ProductEditOverview
          form={form}
          product={product}
          categories={categories ?? []}
          productTypes={productTypes}
          listingValues={listingValues}
          origins={origins}
          families={families}
          brands={brands}
          shopCountry={shopCountry}
          orgs={orgs}
          locations={locations}
          onLocationAdded={team ? undefined : addLocation}
          uploadEndpoints={uploadEndpoints}
          sellsElsewhere={sellsElsewhere}
          draft={draftNotice}
          conflict={rebaser.notice}
          kept={rebaser.kept}
          assist={assist}
          saveLabel={team ? PRODUCT_FORM_SAVE_COPY.teamSave : undefined}
        />
        {leaveSheet}
      </>
    );
  }

  if (stepped) {
    const gone = drafting.gone;
    const sold = created;
    const notices = (
      <>
        {rebaser.notice && (
          <p role="status" className="rounded-card border border-warning/40 bg-warning/10 p-3 text-sm text-foreground">
            {rebaser.notice}
          </p>
        )}
        {gone && (
          <div role="alert" className="flex flex-col gap-2 rounded-card border border-warning/40 bg-warning/10 p-3 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>{gone.message}</span>
            <Button type="button" size="sm" variant="outline" onClick={gone.why === DRAFT_GONE.ON_SALE ? drafting.openProduct : drafting.backToDrafts}>
              {gone.why === DRAFT_GONE.ON_SALE ? DRAFT_NOTICE_COPY_V2.openProduct : DRAFT_NOTICE_COPY_V2.backToDrafts}
            </Button>
          </div>
        )}
      </>
    );
    return (
      <FieldMarksContext.Provider value={{ fields: rebaser.kept, label: DRAFT_NOTICE_COPY_V2.conflictMark }}>
        <ProductStepsForm
          form={form}
          steps={steps}
          categories={categories ?? []}
          productTypes={productTypes}
          listingValues={listingValues}
          origins={origins}
          families={families}
          brands={brands}
          shopCountry={shopCountry}
          orgs={orgs}
          locations={locations}
          onLocationAdded={team ? undefined : addLocation}
          uploadEndpoints={uploadEndpoints}
          copyFrom={copyFrom}
          saveLabel={team ? PRODUCT_FORM_SAVE_COPY.teamPublish : undefined}
          sellsElsewhere={sellsElsewhere}
          created={sold}
          onStartAnother={() => {
            // Same route, so nothing remounts: the next product starts blank by hand.
            form.reset();
            syncStockRows();
            steps.reset();
            setCreated(null);
            drafting.restart(defaultsOf(undefined));
          }}
          draft={draftNotice}
          assist={assist}
          onUploading={assist.setManagerBusy}
          notices={notices}
          onPutOnSale={drafting.sale.tap}
          putting={drafting.sale.busy}
          failure={drafting.sale.failure}
          onViewProduct={() => (drafting.sale.failure === SALE_FAILURE.ALREADY ? drafting.openProduct() : onCancel())}
          save={{ state: drafting.autosave.state, savedAt: drafting.autosave.savedAt, waitingPhotos: drafting.photos.waitingCount }}
          onShowRefused={() => {
            const step = drafting.firstRefusedStep();
            if (step) steps.goTo(step);
          }}
          photosExtra={
            <PhotoTiles
              tiles={drafting.photos.tiles}
              online={drafting.online}
              onAdd={(files) => void drafting.photos.add(files)}
              onRetry={(id) => void drafting.photos.retry(id)}
              onRemove={(id) => void drafting.photos.remove(id)}
            />
          }
        />
        <AlmostThereSheet
          open={!!drafting.sale.sheet}
          missing={drafting.sale.sheet?.missing ?? []}
          reason={drafting.sale.sheet?.reason}
          onGoTo={drafting.goTo}
          onKeep={drafting.sale.closeSheet}
        />
        <OfflineSaleSheet open={drafting.sale.waitingForConnection} onCancel={drafting.sale.cancelWaiting} />
        {leaveSheet}
      </FieldMarksContext.Provider>
    );
  }

  // The effect that mirrored the server's deriveThumbnail lived here until
  // product-video (D18). It re-asserted `thumbnail = images[0]` on every gallery change,
  // which is now the opposite of the rule: the cover is a flag the org sets, and
  // reordering the gallery must leave it alone (R16). The form assigns no cover.

  return (
    <form onSubmit={handleFormSubmit} className="space-y-6">

      {/* Basic Information */}
      <ProductBasicFields
        register={register}
        errors={errors}
        setValue={setValue}
        categories={categories}
        readOnly={readOnly}
      />

      {/* Pricing */}
      <ProductPricingFields
        register={register}
        errors={errors}
        readOnly={readOnly}
      />

      {/* Gallery — photographs and video, in the org's order, one photo as cover.
          Needs the presign route: without one there is no upload to offer. */}
      {!readOnly && !!uploadEndpoints && (
        <Card>
          <CardContent className="pt-6">
            <h2 className="text-lg font-semibold text-foreground mb-4">
              {INDEX_COPY.gallery}
            </h2>
            <FormController
              name="media"
              control={control}
              label={INDEX_COPY.photosAndVideo}
              render={({ field }) => (
                <ProductMediaManager
                  value={field.value as ProductMediaInput[]}
                  onChange={field.onChange}
                  endpoints={uploadEndpoints}
                  shotList={resolveShotList(watch("categoryId"), categories ?? [])}
                  orgId={watch("orgId") || undefined}
                  identifier={watch("name")}
                  // The code, not the id: it is the folder the presign route signs under.
                  orgCode={orgs?.find((org) => org.id === watch("orgId"))?.code}
                  savedMedia={product?.media}
                />
              )}
            />
            {errors.media && (
              <p className="text-destructive text-sm mt-1">
                {errors.media.message ?? errors.media.root?.message}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* View-only gallery */}
      {readOnly && product?.media && product.media.length > 0 && (
        <Card>
          <CardContent className="pt-6">
            <h2 className="text-lg font-semibold text-foreground mb-4">
              {INDEX_COPY.gallery}
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {product.media.map((item) => (
                <div
                  key={item.id}
                  className="relative aspect-[3/4] rounded-lg overflow-hidden border bg-muted"
                >
                  {/* A hosted video has a poster once the worker is done; until then a film mark (video-hosting R3). */}
                  {item.kind === "VIDEO" && !item.poster ? (
                    <span className="absolute inset-0 flex items-center justify-center">
                      <Icon name="video" size="xl" tone="muted" />
                    </span>
                  ) : (
                    <Image
                      src={
                        item.kind === "YOUTUBE"
                          ? youtubePosterUrl(item.ref)
                          : item.kind === "VIDEO"
                            ? (item.poster as string)
                            : item.ref
                      }
                      alt={item.description ?? ""}
                      fill
                      sizes="(min-width: 768px) 25vw, 50vw"
                      unoptimized={item.kind === "YOUTUBE"}
                      className="object-cover"
                    />
                  )}
                  {(item.kind !== "IMAGE" || item.isThumbnail) && (
                    <span className="absolute left-2 top-2 rounded bg-primary px-2 py-1 text-xs text-primary-foreground">
                      {item.isThumbnail ? "Cover" : item.kind === "VIDEO" && item.state !== "ready" ? `Video · ${item.state}` : "Video"}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Inventory */}
      <ProductInventoryFields
        register={register}
        errors={errors}
        readOnly={readOnly}
      />

      {/* Attributes */}
      {/*
        The questions this product's type asks, in place of the free-text sizes and colours
        boxes — a colour typed three ways is three colours to a marketplace
        ([listing-vocabulary](../../../../docs/specs/listing-vocabulary/)).
      */}
      <ProductFactFields
        control={control}
        register={register}
        errors={errors}
        setValue={setValue}
        families={families}
        orgId={watch("orgId") || ""}
        categoryId={watch("categoryId") || ""}
        categories={categories ?? []}
        productTypes={productTypes}
        initialValues={listingValues}
        origins={origins}
        readOnly={readOnly}
      />

      {/* Flags */}
      <ProductFlagsFields control={control} readOnly={readOnly} />

      {/* Org Shipping */}
      <ProductOrgShippingFields
        register={register}
        errors={errors}
        watch={watch}
        orgs={orgs}
        locations={locations}
        onLocationAdded={addLocation}
        readOnly={readOnly}
      />

      {/* Actions */}
      {formError && (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {formError}
        </div>
      )}

      {/* Create is the steps and edit the overview, so what is left here is the read-only view. */}
      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={handleCancel}>
          {INDEX_COPY.close}
        </Button>
      </div>
    </form>
  );
}

// Re-export individual field components for flexibility
export { ProductBasicFields } from "./ProductBasicFields";
export { ProductPricingFields } from "./ProductPricingFields";
export { ProductInventoryFields } from "./ProductInventoryFields";
export { ProductFactFields } from "./ProductFactFields";
export { ProductFlagsFields } from "./ProductFlagsFields";
export { ProductOrgShippingFields } from "./ProductOrgShippingFields";
