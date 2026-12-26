"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { answered } from "@server/listing/fill-facts";
import type { ProductDetails, ProductFormInput } from "@/components/product/console/types";
import { SUGGESTION_FIELDS, type SuggestionField, type SuggestionFill } from "@server/catalog/suggestion-marks.types";
import type { SuggestionResultDTO } from "@server/listing/assist.types";
import { ASSIST_COPY } from "./assist-copy";
import { isEmptyField, planApply, sameValue, valueOfProduct, type SuggestableValues } from "./assist-fields";
import { ASKS_BEFORE_COUNTING, PANEL, photoCountsFor, type PanelKind, type PhotoCounts } from "./assist-panel";
import { PREPARED, useSuggest, type Prepared } from "./useSuggest";
import { useAssistUsage } from "./useAssistUsage";
import { useListingQuestions } from "./useListingQuestions";
import { useSuggestionMarks, type DeviceMarks } from "./useSuggestionMarks";
import { FLUSH, type FlushOutcome } from "./useDraftAutosave";
import type { ProductStepKey } from "./product-steps";
import type { HeardNumber } from "@server/content/voice/voice.types";
import type { ProductMediaInput } from "@server/catalog/media";
import { adoptedMedia, formMediaOf } from "@/components/listing/video/video-use";
import type { VideoGalleryDTO } from "@server/content/video/video.types";

/** The form, as the flow needs it. */
interface AssistForm {
  getValues: () => ProductFormInput;
  setValue: (name: never, value: never, options?: { shouldDirty?: boolean }) => void;
  watch: (callback: (values: unknown, info: { name?: string }) => void) => { unsubscribe: () => void };
}

export interface AssistFlowArgs {
  form: AssistForm;
  autosave: { flush: () => Promise<FlushOutcome>; id: () => string | null; adopt: (fields: Record<string, unknown>) => void; adoptVersion: (version: number, fields: Record<string, unknown>) => boolean; takenMediaRefs: () => string[] };
  marks: ReturnType<typeof useSuggestionMarks>;
  orgId: string;
  team: boolean;
  online: boolean;
  /** A product on sale: a suggestion fills the form only, and Save sends it (Q9, A5). */
  onSale: boolean;
  product: ProductDetails | undefined;
  /** Photographs waiting on the device, and whether the gallery is uploading one now. */
  waitingTiles: { uploading: number; failed: number };
  /** False for a read-only view: nothing is asked of the server. */
  enabled: boolean;
  step: ProductStepKey;
  goToStep: (step: ProductStepKey) => void;
  /** Stock has been recorded: the minimum's open items stand in for questions until a category is chosen. */
  stockRecorded: () => boolean;
  /** The team must say why before a first save makes a draft (Q22). */
  canCreate: () => boolean;
  askForReason: () => void;
}

/** The marks the server holds for a draft, read as the device's: each field holds the value it was given. */
export function marksOfProduct(product: ProductDetails | undefined): DeviceMarks {
  const out: DeviceMarks = {};
  if (!product?.suggestionMarks) return out;
  for (const field of SUGGESTION_FIELDS) {
    const id = product.suggestionMarks[field];
    if (id) out[field] = { id, value: valueOfProduct(product, field) };
  }
  return out;
}

const valuesOf = (form: AssistForm): SuggestableValues => form.getValues() as unknown as SuggestableValues;

/**
 * Everything "Write it for me" does beyond drawing (ai-listing-assist D15, ux.md W1-W5): the ask, what a reply does to
 * the form, the offers under filled fields, the marks, the count line and the questions. One composition, so the panel
 * and the fields only render.
 */
export function useAssistFlow(args: AssistFlowArgs) {
  const { form, autosave, marks, orgId, team, product } = args;
  const [asked, setAsked] = useState(false);
  const router = useRouter();
  // The gallery's own upload: whether one is going up, and how many of the last one did not (a failed one is not "no photo").
  const [manager, setManager] = useState({ busy: false, failed: 0 });
  const setManagerBusy = useCallback((busy: boolean, failed = 0) => setManager((now) => (now.busy === busy && now.failed === failed ? now : { busy, failed })), []);
  const [offers, setOffers] = useState<Partial<Record<SuggestionField, { text: SuggestionFill[SuggestionField]; writingId: string }>>>({});
  const [result, setResult] = useState<SuggestionResultDTO | null>(null);
  const [askCategory, setAskCategory] = useState(false);
  const [openCategory, setOpenCategory] = useState(false);
  const [photoCount, setPhotoCount] = useState(0);
  /** Numbers heard in a video's words: the panel's rows take them once (video-input D5; only the shop's Yes fills a field). */
  const [videoNumbers, setVideoNumbers] = useState<HeardNumber[] | null>(null);

  const productId = autosave.id() ?? product?.id ?? null;
  const [stepSeen, setStepSeen] = useState(0);
  const usage = useAssistUsage(orgId, team, args.enabled);
  // Back on What it is, the questions are asked again: what was answered meanwhile has moved them (ux.md W4 Stale).
  useEffect(() => setStepSeen((n) => n + 1), [args.step]);
  const questions = useListingQuestions(orgId, team, args.enabled ? productId : null, [stepSeen, result?.askId]);

  const uploading = (manager.busy ? 1 : 0) + args.waitingTiles.uploading;
  const photosNow = (): PhotoCounts => ({
    landed: ((form.getValues().media ?? []) as Array<{ kind: string }>).filter((item) => item.kind === "IMAGE").length,
    uploading,
    failed: args.waitingTiles.failed + manager.failed,
  });

  const prepare = useCallback(async (): Promise<Prepared> => {
    if (!autosave.id() && !args.canCreate()) {
      args.askForReason();
      return { kind: PREPARED.BLOCKED };
    }
    const outcome = await autosave.flush();
    const id = autosave.id();
    if (id) return { kind: PREPARED.READY, id };
    return outcome === FLUSH.OFFLINE ? { kind: PREPARED.OFFLINE } : { kind: PREPARED.BLOCKED };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read through the latest args at the tap
  }, [autosave]);

  /** A reply: what the server wrote is taken clean, an empty field on a product on sale is filled here, the rest is offered. */
  const onResult = useCallback(
    (reply: SuggestionResultDTO) => {
      setResult(reply);
      setPhotoCount(photoCountsFor(photosNow()));
      usage.adopt(reply.usage);
      if (!reply.writingId) return;
      const plan = planApply(reply, valuesOf(form), marks.touched(), args.onSale);
      autosave.adopt(plan.held as Record<string, unknown>);
      marks.writing(() => {
        for (const [field, value] of Object.entries({ ...plan.adopt, ...plan.local })) form.setValue(field as never, value as never, { shouldDirty: field in plan.local });
      });
      for (const [field, value] of Object.entries({ ...plan.adopt, ...plan.local })) marks.mark(field as SuggestionField, reply.writingId, value);
      setOffers(Object.fromEntries(Object.entries(plan.offer).map(([field, text]) => [field, { text, writingId: reply.writingId as string }])));
      // Partial (programme Q45): the rest filled, the category not, and the person has none chosen.
      const partial = reply.offers.categoryId === undefined && !valuesOf(form).categoryId && Object.keys({ ...plan.adopt, ...plan.local, ...plan.offer }).length > 0;
      setAskCategory(partial);
      setOpenCategory(partial);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads the form and marks at the moment the reply lands
    [form, marks, autosave, usage.adopt],
  );

  // Read at the moment the ask ends: the person may have moved on while it ran.
  const stepNow = useRef(args);
  stepNow.current = args;
  const toastAway = useCallback((kind: PanelKind) => {
    const now = stepNow.current;
    if (now.step === "what") return;
    if (kind === PANEL.DONE) toast.success(ASSIST_COPY.toastIn, { action: { label: ASSIST_COPY.see, onClick: () => now.goToStep("what") } });
    else if (kind === PANEL.FAILED || kind === PANEL.NOTHING_USABLE) toast.error(ASSIST_COPY.toastFailed);
  }, []);

  const suggest = useSuggest({
    orgId,
    team,
    online: args.online,
    photos: photosNow,
    uploading,
    prepare,
    onBegin: () => {
      setAsked(true);
      marks.begin();
    },
    onEnd: marks.end,
    onResult,
    onTimeout: () => {
      if (!args.onSale) router.refresh();
    },
    onFinished: (kind) => {
      usage.refresh();
      setStepSeen((n) => n + 1);
      toastAway(kind);
    },
    refreshUsage: usage.refresh,
  });

  // A newer product (after a timed-out ask the server may still have filled the draft before it stopped, D8; or a
  // reopened draft): its marked fields are shown as marked, and an empty untouched field takes what the server wrote.
  useEffect(() => {
    if (!product?.suggestionMarks) return;
    const values = valuesOf(form) as unknown as Record<string, unknown>;
    const fill: Record<string, unknown> = {};
    for (const field of SUGGESTION_FIELDS) {
      const id = product.suggestionMarks[field];
      if (!id || marks.get(field)) continue;
      const value = valueOfProduct(product, field);
      if (sameValue(values[field], value)) marks.mark(field, id, value);
      else if (isEmptyField(field, values as SuggestableValues) && !marks.touched().has(field)) {
        fill[field] = value;
        marks.mark(field, id, value);
      }
    }
    if (Object.keys(fill).length === 0) return;
    autosave.adopt(fill);
    marks.writing(() => {
      for (const [field, value] of Object.entries(fill)) form.setValue(field as never, value as never);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a newer product moves this
  }, [product]);

  /**
   * The server added to this draft's gallery (a use's frames, a shown video, the job's own append): the version the next save
   * claims moves with it and the form takes the server's gallery, keeping what was added here that no save has taken (video-input D7).
   */
  const adoptGallery = useCallback(
    (gallery: VideoGalleryDTO) => {
      const current = (form.getValues().media ?? []) as ProductMediaInput[];
      const server = formMediaOf(gallery, current);
      const held = autosave.takenMediaRefs();
      if (!autosave.adoptVersion(gallery.version, { media: server })) return;
      // What the shop removed or moved in the form at this moment stands; the next save carries it (the server's gallery was `held` plus what it added).
      form.setValue("media" as never, adoptedMedia(server, current, held) as never, { shouldDirty: false });
    },
    [form, autosave],
  );

  /** "Use this": the suggestion goes in and the field is marked; the next save carries the mark (D15). */
  const use = useCallback(
    (field: SuggestionField, setCategory?: (id: string) => void) => {
      const offer = offers[field];
      if (!offer) return;
      marks.expect(field, offer.writingId, offer.text);
      if (field === "categoryId" && setCategory) setCategory(offer.text as string);
      else form.setValue(field as never, offer.text as never, { shouldDirty: true });
      setOffers(({ [field]: _gone, ...rest }) => rest);
    },
    [offers, marks, form],
  );
  const keep = useCallback((field: SuggestionField) => setOffers(({ [field]: _gone, ...rest }) => rest), []);

  const values = valuesOf(form) as unknown as Record<string, unknown>;
  const marked = SUGGESTION_FIELDS.filter((field) => {
    const held = marks.marks[field];
    return !!held && sameValue(values[field], held.value);
  });

  const visibleQuestions = useMemo(() => {
    const facts = (form.getValues().facts ?? {}) as Record<string, unknown>;
    const measures = (form.getValues().measurements ?? {}) as Record<string, unknown>;
    return questions.questions.filter((question) => !answered((question.answer === "measure" ? measures : facts)[question.key] as never));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the answers typed are read on each render of the form
  }, [questions.questions, JSON.stringify(form.getValues().facts), JSON.stringify(form.getValues().measurements)]);

  // W4 shows after the first suggestion, or when none can be made or writing is paused (ux.md W4 First use).
  const questionsOpen = !!result || usage.usage?.standing != null || [PANEL.FAILED, PANEL.REFUSED, PANEL.UNAVAILABLE_NOW, PANEL.PHOTO_REFUSED, PANEL.NOTHING_USABLE, PANEL.PHOTOS_CHANGED].includes(suggest.panel.kind as never);

  return {
    ...suggest,
    questionsOpen,
    usage: usage.usage,
    refreshUsage: usage.refresh,
    result,
    onSale: args.onSale,
    asking: result?.askedOnProduct ?? 0,
    countsAsAnother: (result?.askedOnProduct ?? 0) >= ASKS_BEFORE_COUNTING,
    photosWritten: result && result.status === "written" && result.photosUsed < photoCount ? result.photosUsed : null,
    photos: photosNow,
    offers,
    use,
    keep,
    marked,
    askCategory,
    openCategory,
    categoryOpened: () => setOpenCategory(false),
    categoryPicked: () => {
      setAskCategory(false);
      setOpenCategory(false);
    },
    questions: visibleQuestions,
    stockRecorded: args.stockRecorded,
    noType: questions.noType,
    productId,
    orgId,
    team,
    enabled: args.enabled,
    online: args.online,
    prepare,
    /** A number the shop confirmed from a spoken note, put in its own field: the form's save carries it (voice-input Q9). */
    adoptGallery,
    goTo: args.goToStep,
    step: args.step,
    /** A reply the server made without a call (a read's own suggestion): applied as a reply is. */
    adoptReply: onResult,
    videoNumbers,
    giveVideoNumbers: setVideoNumbers,
    /** The form's media as it stands, for a ticked frame's room and a product on sale's own addition (Q15). */
    media: () => (form.getValues().media ?? []) as ProductMediaInput[],
    setMedia: (media: ProductMediaInput[]) => form.setValue("media" as never, media as never, { shouldDirty: true }),
    fillField: (name: string, value: unknown) => form.setValue(name as never, value as never, { shouldDirty: true }),
    setManagerBusy,
    asked,
    marksHandle: marks,
  };
}
export type AssistFlow = ReturnType<typeof useAssistFlow>;

/** What the flow reads of the draft composition: its autosave, connection, waiting photographs and the team's reason rule. */
export function assistArgsOf(
  drafting: {
    autosave: AssistFlowArgs["autosave"];
    online: boolean;
    photos: { tiles: Array<{ status: string }> };
    stockTouched: () => boolean;
    reasonGiven: () => boolean;
    askForReason: () => void;
  },
  product: ProductDetails | undefined,
): Pick<AssistFlowArgs, "autosave" | "online" | "product" | "waitingTiles" | "stockRecorded" | "canCreate" | "askForReason"> {
  return {
    autosave: drafting.autosave,
    online: drafting.online,
    product,
    waitingTiles: {
      uploading: drafting.photos.tiles.filter((tile) => tile.status === "uploading").length,
      failed: drafting.photos.tiles.filter((tile) => tile.status === "failed").length,
    },
    stockRecorded: () => drafting.stockTouched() || (product?.stockLocations.length ?? 0) > 0,
    canCreate: drafting.reasonGiven,
    askForReason: drafting.askForReason,
  };
}
