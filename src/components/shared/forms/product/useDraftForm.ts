"use client";

import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { useRouter } from "next/navigation";
import type { ProductsApiClient } from "@/components/product/console/productsApiClient";
import type { ProductDetails, ProductFormInput } from "@/components/product/console/types";
import { useOnline } from "@/hooks/core/useOnline";
import { editDraftKey, writeFormDraft } from "@/hooks/forms/useFormPersist";
import { buildImagePath } from "@server/catalog/image-paths";
import { MAX_MEDIA_PER_PRODUCT, type ProductMediaInput } from "@server/catalog/media";
import { DRAFT_STEPS, PUT_ON_SALE_REASON, SALE_ITEM, type DraftStep, type SaleItem } from "@server/catalog/product-draft.types";
import type { ProductTypeRecord } from "@server/listing/product-type.types";
import type { UploadEndpoints } from "@/lib/image/upload-endpoints";
import { formValue, missingNow, saleItemStep } from "./draft-payload";
import { useActiveSeconds } from "./useActiveSeconds";
import { TEAM_REASON_REQUIRED } from "@/lib/validation/schemas/product.schema";
import { DRAFT_GONE, useDraftAutosave, type DraftFormHandle, type DraftGone } from "./useDraftAutosave";
import { useReviewSale } from "./useReviewSale";
import { usePutOnSale, type SoldProduct } from "./usePutOnSale";
import { useWaitingPhotos } from "./useWaitingPhotos";
import type { RebaseListener, useEditRebase } from "./useEditRebase";
import { FIELD_STEP, type ProductStepKey } from "./product-steps";

/** A draft read again after this long away is re-read from the server (ux.md S2 Stale). */
export const STALE_AFTER_MS = 10 * 60 * 1000;

/** The form's draft step keys are the same five as its screen's steps (product-steps.ts). */
/** The Drafts shelf, as the products screen of either portal reads it (listing-drafts D4). */
const DRAFTS_SHELF_QUERY = `?shelf=${"drafts"}`;

const asStep = (key: ProductStepKey): DraftStep => DRAFT_STEPS.find((step) => step === key) ?? "photos";

/** The first field of an item, to take the shop to it (ux.md S3 "Go to"). */
export const ITEM_FIELD: Record<SaleItem, string> = {
  [SALE_ITEM.PHOTO]: "media",
  [SALE_ITEM.NAME]: "name",
  [SALE_ITEM.CATEGORY]: "categoryId",
  [SALE_ITEM.PRICE]: "price",
  [SALE_ITEM.STOCK]: "stockLocations.0.quantity",
  [SALE_ITEM.WEIGHT]: "weight",
  [SALE_ITEM.DESCRIPTION]: "description",
};

interface Args {
  form: DraftFormHandle & {
    setValue: (name: never, value: never, options?: { shouldDirty?: boolean }) => void;
    watch: (callback: (values: unknown, info: { name?: string }) => void) => { unsubscribe: () => void };
    setFocus: (name: never) => void;
  };
  api: ProductsApiClient;
  /** False for a product on sale (see useDraftAutosave). */
  enabled: boolean;
  product: ProductDetails | undefined;
  orgId: string;
  orgCode: string | undefined;
  opened: ProductFormInput;
  versionRef: MutableRefObject<number>;
  /** What the rebase tells the autosave, filled in here: the rebase is made before this hook. */
  listen: RefObject<RebaseListener>;
  rebaser: ReturnType<typeof useEditRebase>;
  /** The marks a save of these fields carries (ai-listing-assist D15). */
  marksFor?: (fields: readonly string[]) => Record<string, string>;
  step: ProductStepKey;
  goToStep: (step: ProductStepKey) => void;
  productType: ProductTypeRecord | null;
  copyFromId?: string;
  team?: { shopName: string };
  uploadEndpoints?: UploadEndpoints;
  /** Where "Back to drafts" and "Open product" go: the products screen of whichever portal this is. */
  base: string;
  /** The first save made the draft (listing-chat D10): the header's Back to chat needs its id. */
  onDraftMade?: (id: string) => void;
  onSold: (product: SoldProduct) => void;
}

/**
 * Everything a form on a draft does beyond a form (listing-drafts D17): autosave and its offline queue, photographs
 * waiting for a connection, the seconds spent, Put on sale and its sheets, and the notices a draft changed elsewhere
 * needs. One composition, so the form component stays a layout.
 */
export function useDraftForm(args: Args) {
  const { form, api, product, orgId, versionRef, rebaser, base } = args;
  const router = useRouter();
  const online = useOnline();
  const seconds = useActiveSeconds();
  const [gone, setGone] = useState<{ why: DraftGone; message: string } | null>(null);
  const [draftId, setDraftId] = useState<string | null>(product?.id ?? null);
  /** The team's reason, read at the moment a save goes (the field is uncontrolled). */
  const reasonNow = () => ((form.getValues() as { reason?: string }).reason ?? "").trim();
  const reasonGiven = () => !args.team || reasonNow().length >= 3;

  const stockRecorded = (product?.stockLocations.length ?? 0) > 0;
  /** The shop has been at the stock box: only then is its number (even zero) a recorded row, never the form's untouched 0 (R4, A5). */
  const stockTouched = useRef(stockRecorded);
  const touchedNow = () => stockTouched.current;

  const editHref = (id: string) => `${base}/${id}/edit`;
  const draftsHref = `${base}${DRAFTS_SHELF_QUERY}`;

  const autosave = useDraftAutosave({
    enabled: args.enabled,
    draftId: product?.id ?? null,
    orgId,
    versionRef,
    api,
    form,
    opened: args.opened,
    stockRecorded,
    step: asStep(args.step),
    productType: args.productType,
    copyFromId: args.copyFromId,
    getReason: args.team ? reasonNow : undefined,
    // The team's first save needs the reason the shop will read; typing waits on the device until it is given (Q22).
    canCreate: reasonGiven,
    onCreated: (id) => {
      setDraftId(id);
      args.onDraftMade?.(id);
      if (typeof window !== "undefined") window.history.replaceState(window.history.state, "", editHref(id));
    },
    stockTouched: touchedNow,
    onConflict: (error, mine, changed) => {
      const id = autosave.id();
      if (product || !id) {
        rebaser.refused(error, mine, changed);
        return;
      }
      // Made in this tab, so the page has no product to refresh into: open the draft's own page, where the queue is put back.
      window.location.assign(editHref(id));
    },
    onGone: (why, message) => setGone({ why, message }),
    // Carrying on from a conflict: the next save that goes through ends the notice and its marks (ux.md S2 Refused).
    onSaved: () => rebaser.dismiss(),
    takeSeconds: seconds.take,
    giveSeconds: seconds.give,
    marksFor: args.marksFor,
  });

  // What the autosave measures against follows a rebase onto a newer copy (A15).
  args.listen.current = {
    onLatest: (latest) => autosave.rebased(latest, true),
    onReapplied: () => void 0,
    unsaved: autosave.unsaved,
  };

  const queueKey = autosave.queueKey();
  const photos = useWaitingPhotos({
    store: autosave.store,
    queueKey,
    online,
    endpoints: args.uploadEndpoints ?? { token: "" },
    pathFor: (file) => buildImagePath("org", file.name, form.getValues().name, args.orgCode),
    onUploaded: (urls) => {
      const current = form.getValues().media ?? [];
      const added: ProductMediaInput[] = urls.filter((url) => !current.some((item) => item.ref === url)).map((url) => ({ kind: "IMAGE", ref: url, isThumbnail: false, slot: null }));
      form.setValue("media" as never, [...current, ...added].slice(0, MAX_MEDIA_PER_PRODUCT) as never, { shouldDirty: true });
    },
  });

  // What a closed tab left: typing put back over the draft as the shop's own, with a conflict's words if one was met (A14, A15).
  useEffect(() => {
    if (!args.enabled) return;
    let live = true;
    void autosave.store.load(queueKey).then((queued) => {
      if (!live) return;
      const fields = Object.keys(queued.changes);
      for (const field of fields) form.setValue(field as never, formValue(field, queued.changes[field]) as never, { shouldDirty: true });
      if (fields.includes("stockLocations")) stockTouched.current = true;
      if (queued.notice) rebaser.adopt(queued.notice, fields);
      if (fields.length > 0) autosave.touched();
    });
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, at the draft's own mount
  }, []);

  // Typing is a change: the autosave sends it after three quiet seconds, and a refused field forgets its refusal once edited.
  useEffect(() => {
    if (!args.enabled) return;
    const subscription = form.watch((_values, { name }) => {
      if (!name) return;
      const field = name.split(".")[0];
      if (autosave.refusedNow().includes(field)) {
        form.clearErrors(field as never);
        autosave.clearRefusal(field);
      }
      autosave.touched();
    });
    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A change or a leave on a stock box is the shop recording it, which a value that equals the untouched 0 cannot say.
  useEffect(() => {
    if (!args.enabled) return;
    const mark = (event: Event) => {
      const name = (event.target as { name?: unknown } | null)?.name;
      // Only a number typed in a quantity box records stock: passing through it, or the location, records nothing (R4).
      if (typeof name !== "string" || !/^stockLocations\.\d+\.quantity$/.test(name)) return;
      stockTouched.current = true;
      autosave.touched();
    };
    document.addEventListener("input", mark);
    return () => {
      document.removeEventListener("input", mark);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A draft read again after a long time away may have moved on elsewhere (ux.md S2 Stale).
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt >= STALE_AFTER_MS && product) router.refresh();
      hiddenAt = null;
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [product, router]);

  const missingLocally = () => missingNow(form.getValues(), touchedNow());

  const sale = usePutOnSale({
    flush: autosave.flush,
    draftId: autosave.id,
    missingLocally,
    command: (channels) => {
      const price = form.getValues().salePrice;
      return autosave.putOnSale(typeof price === "number" && Number.isFinite(price) && price > 0 ? price : null, channels);
    },
    online,
    goToStep: args.goToStep,
    showFirstRefusal: () => {
      const first = autosave.refusedNow()[0];
      if (first) args.goToStep(stepOfField(first));
    },
    readyToSend: () => {
      if (reasonGiven()) return true;
      // The reason has no step of its own: it sits in the banner above every step, so the error is in sight from wherever the tap was (Q22).
      form.setError("reason" as never, { type: "required", message: TEAM_REASON_REQUIRED });
      return false;
    },
    onConflict: (error) => rebaser.refused(error, form.getValues(), autosave.unsaved()),
    onGone: (message) => setGone({ why: DRAFT_GONE.REMOVED, message }),
    onSold: args.onSold,
  });

  /** The team must say why before a first save makes a draft: "Write it for me" asks the same way Put on sale does (Q22). */
  const askForReason = () => form.setError("reason" as never, { type: "required", message: TEAM_REASON_REQUIRED });

  /** "Go to {item}": closes the sheet and focuses the field (S3). */
  const goTo = (item: SaleItem) => {
    sale.closeSheet();
    args.goToStep(saleItemStep(item));
    requestAnimationFrame(() => {
      // No pickup address: stock can't be recorded anywhere, so Go to opens today's address sheet (ux.md S3, no address).
      const noAddress = item === SALE_ITEM.STOCK && sale.sheet?.reason === PUT_ON_SALE_REASON.NO_PICKUP_ADDRESS;
      const add = noAddress ? document.querySelector<HTMLElement>("[data-add-location]") : null;
      if (add) add.click();
      else form.setFocus(ITEM_FIELD[item] as never);
    });
  };

  /** "Open product": today's edit of the product on sale, these changes kept as its device draft (R10). */
  const openProduct = () => {
    const id = autosave.id();
    if (!id) return;
    void autosave.store.load(autosave.queueKey()).then((queued) => {
      if (Object.keys(queued.changes).length > 0) writeFormDraft(editDraftKey(id), queued.changes, { seenVersion: versionRef.current });
      router.push(editHref(id));
    });
  };

  /** The ready card, preview and "Where it will sell" of this draft (sale-preview U5). */
  const review = useReviewSale({ form, orgId, team: !!args.team, drafting: { autosave, stockTouched: touchedNow }, onReview: args.step === "review" });

  return {
    autosave,
    photos,
    sale,
    review,
    online,
    draftId,
    reasonGiven,
    askForReason,
    stockTouched: touchedNow,
    gone,
    goTo,
    openProduct,
    backToDrafts: () => router.push(draftsHref),
    /** The step holding the first refused field, so the save line's Show opens it. */
    firstRefusedStep: () => {
      const first = autosave.refusedNow()[0];
      return first ? stepOfField(first) : null;
    },
    /** A new product after one was put on sale: nothing held over. */
    restart: (opened: ProductFormInput) => {
      setDraftId(null);
      stockTouched.current = false;
      autosave.restart(opened);
    },
  };
}

/** The step holding a refused field, so the save line's Show opens it. */
function stepOfField(field: string): ProductStepKey {
  return (FIELD_STEP as Record<string, ProductStepKey>)[field] ?? "review";
}
