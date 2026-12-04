"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import NextImage from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ActionBar } from "@/components/shared/action-bar";
import { TaskDialog } from "@/components/shared/overlays/task-dialog";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { MediaLibraryPicker } from "@/components/product/media-library-picker";
import { CommentRulePanel, commentRuleOn } from "@/components/automations/comment-rule-panel";
import { CaptionKeywordHint } from "@/components/automations/caption-keyword-hint";
import { useComposerCommentRule, type ComposerCommentRule } from "@/components/automations/useCommentRule";
import { COMMENT_RULES_COPY } from "@/components/automations/comment-rules-copy";
import type { MediaAssetDto } from "@server/catalog/media-library.types";
import {
  POST_COPY,
  POST_DESTINATION_KIND,
  POST_DESTINATION_KINDS,
  POST_MEDIA_KIND,
  POST_MEDIA_MAX,
  POST_STATE,
  POST_TAB,
  type PostComposerContextDTO,
  type PostDestinationKind,
  type PostDetailDTO,
  type PostMediaDTO,
} from "@server/social/post.types";
import { ROUTES } from "@server/shared/routes";
import { PostProductsField } from "./post-products-field";
import { PostWhenPicker, type WhenValue } from "./post-when-picker";
import { captionCounter, firstPlaces, fromMinute, indiaMinute, savedAgo, shapeLine, waitingPlatforms, whenWords } from "./post-view";
import { COMPOSER_COPY, INSTAGRAM_FOLD_COPY, PLACE_COPY } from "./social-copy";
import { aiNote, IG_ASPECT, type IgAspect } from "./instagram-fold";
import { PostInstagramFold } from "./post-instagram-fold";
import { CaptionWriter } from "./caption-writer";
import { CaptionPriceNote, PostPictureMaker } from "./post-ai-tools";
import { usePostDraft, type PostContentState, type PostProduct } from "./usePostDraft";
import { COMPOSER_FIELDS, RETRYABLE, usePostSchedule, type ComposerField } from "./usePostSchedule";

interface PostComposerProps {
  orgId: string;
  /** Editing or carrying on with a post; null for New post. */
  initial: PostDetailDTO | null;
  context: PostComposerContextDTO;
  productSearchPath: string;
  initialProducts: PostProduct[];
  /** The post's comment-to-DM rule, null before its first save or schedule (comment-automations R1). */
  commentRule: ComposerCommentRule;
}

const STRIP_SIZES = "96px";
const PREVIEW_SIZES = "(min-width: 1024px) 360px, 100vw";

const mediaOf = (asset: MediaAssetDto): PostMediaDTO => ({
  id: asset.id,
  kind: asset.kind === "IMAGE" ? POST_MEDIA_KIND.IMAGE : asset.kind === "VIDEO" ? POST_MEDIA_KIND.VIDEO : POST_MEDIA_KIND.OTHER,
  src: asset.kind === "IMAGE" ? asset.ref : asset.poster,
  missing: false,
  aiMade: asset.aiMade,
});

/**
 * The composer (post-composer ux.md "The composer, top to bottom"): pictures, where, caption, products, when, and
 * one action. Its state is in `usePostDraft` (autosave) and `usePostSchedule` (the write); it only renders.
 */
export function PostComposer({ orgId, initial, context, productSearchPath, initialProducts, commentRule }: PostComposerProps) {
  const router = useRouter();
  // Changed on another screen (Q15): the page reads the newer post again, and the composer starts from it.
  const onStale = useCallback(() => {
    toast.error(POST_COPY.stale);
    router.refresh();
  }, [router]);
  const draft = usePostDraft(orgId, initial, firstPlaces(context.lastDestinations), onStale);
  const schedule = usePostSchedule(orgId);
  // An edit keeps its time while it is still ahead; a duplicate's When starts empty (Q7).
  const [at, setAt] = useState<WhenValue>(() =>
    initial?.post.scheduledAt && new Date(initial.post.scheduledAt) > new Date() ? indiaMinute(new Date(initial.post.scheduledAt)) : undefined,
  );
  const [picking, setPicking] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [refs, setRefs] = useState<ReadonlyMap<string, string>>(new Map());
  const [now, setNow] = useState(() => new Date());
  const captionId = useId();
  const captionBox = useRef<HTMLTextAreaElement>(null);
  const [writing, setWriting] = useState(false);
  const { content, update } = draft;
  const productNames = content.products.map((p) => p.name);
  // The panel is automations' (comment-automations Q23); it saves against the post, so the draft is flushed first.
  const onRuleStale = useCallback(() => {
    toast.error(COMMENT_RULES_COPY.stale);
    router.refresh();
  }, [router]);
  const comments = useComposerCommentRule(orgId, commentRule, productNames, draft.flush, onRuleStale);
  // A picture's ref is its src; a video's is known once picked here, so the picker ticks what the post holds.
  const taken = new Set(
    content.media.flatMap((m) => {
      const ref = refs.get(m.id) ?? (m.kind === POST_MEDIA_KIND.IMAGE ? m.src : null);
      return ref ? [ref] : [];
    }),
  );

  // The "saved · 4 min ago" line moves on by itself.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Schedule with a problem scrolls to the first one and marks it (ux-patterns §3).
  useEffect(() => {
    const first = COMPOSER_FIELDS.find((f) => schedule.problems[f]);
    if (first) document.getElementById(`composer-${first}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [schedule.problems]);

  const editing = draft.post !== null && draft.post.state !== POST_STATE.DRAFT;
  const picked = content.destinations;
  const waiting = waitingPlatforms(picked, context.connected);
  const allWaiting = picked.length > 0 && picked.every((k) => !context.connected[k]);
  const someWaiting = waiting.length > 0 && !allWaiting;
  const commentable = picked.includes(POST_DESTINATION_KIND.IG_FEED);
  const onlyStory = picked.length > 0 && picked.every((k) => k === POST_DESTINATION_KIND.IG_STORY);
  const mainLabel = editing ? COMPOSER_COPY.saveChanges : allWaiting ? COMPOSER_COPY.savePost : at === null ? COMPOSER_COPY.postNow : COMPOSER_COPY.schedule;
  const problem = (field: ComposerField) => schedule.problems[field];
  const igPicked = picked.some((k) => k === POST_DESTINATION_KIND.IG_FEED || k === POST_DESTINATION_KIND.IG_STORY);
  const note = aiNote(content.media, picked);

  async function submit() {
    // No time picked is Now for a post that waits anyway, and a question otherwise.
    const when: WhenValue = allWaiting && at === undefined ? null : at;
    // An unsaved panel would let the schedule hook make its default rule over the shop's choice (Q12, Q17).
    if (commentable && !(await comments.flush())) {
      toast.error(COMMENT_RULES_COPY.notSaved);
      document.getElementById("composer-comment-rule")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const post = await schedule.submit(content, when, draft.flush, onStale);
    if (!post) return;
    if (post.state === POST_STATE.SAVED) {
      toast.success(COMPOSER_COPY.savedWaiting(waiting.join(", ")));
      router.push(ROUTES.org.posts(orgId, POST_TAB.SAVED));
    } else if (editing) {
      toast.success(COMPOSER_COPY.changesSaved);
      router.push(ROUTES.org.post(orgId, post.id));
    } else if (post.scheduledAt && typeof when === "string") {
      toast.success(COMPOSER_COPY.scheduledFor(whenWords(fromMinute(when))));
      router.push(ROUTES.org.posts(orgId, POST_TAB.SCHEDULED));
    } else {
      router.push(ROUTES.org.posts(orgId, POST_TAB.PUBLISHED));
    }
  }

  function pick(asset: MediaAssetDto) {
    if (content.media.some((m) => m.id === asset.id)) return;
    if (content.media.length >= POST_MEDIA_MAX) {
      toast.info(COMPOSER_COPY.carouselFull);
      return;
    }
    setRefs((current) => new Map(current).set(asset.id, asset.ref));
    update((c) => ({ ...c, media: [...c.media, mediaOf(asset)] }));
  }
  /** A drafted caption is editable at once, with the cursor at its end (ux.md Success). */
  function captionWritten(caption: string) {
    update((c) => ({ ...c, caption }));
    requestAnimationFrame(() => {
      const box = captionBox.current;
      box?.focus();
      box?.setSelectionRange(caption.length, caption.length);
    });
  }
  const unpick = (asset: MediaAssetDto) => update((c) => ({ ...c, media: c.media.filter((m) => m.id !== asset.id) }));
  const move = (index: number, by: -1 | 1) =>
    update((c) => {
      const media = [...c.media];
      const [item] = media.splice(index, 1);
      media.splice(index + by, 0, item);
      return { ...c, media };
    });
  const togglePlace = (kind: PostDestinationKind) =>
    update((c) => ({ ...c, destinations: c.destinations.includes(kind) ? c.destinations.filter((k) => k !== kind) : POST_DESTINATION_KINDS.filter((k) => k === kind || c.destinations.includes(k)) }));

  if (schedule.locked) {
    return (
      <div className="space-y-3 rounded-card border border-border bg-card p-4">
        <p className="text-body">{POST_COPY.notEditable}</p>
        {draft.post && (
          <Button asChild>
            <Link href={ROUTES.org.post(orgId, draft.post.id)} prefetch={false}>
              {COMPOSER_COPY.seePost}
            </Link>
          </Button>
        )}
      </div>
    );
  }

  const preview = <PostPreview content={content} onAspect={(aspect) => update((c) => ({ ...c, instagram: { ...c.instagram, aspect } }))} />;
  const statusLine = draft.saving
    ? COMPOSER_COPY.savingDraft
    : draft.autosaves && draft.post
      ? savedAgo(draft.post.updatedAt, now)
      : null;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
      <div className="space-y-8 pb-8">
        {/* 1. Pictures */}
        <section id="composer-mediaIds" className="space-y-3">
          <SectionHeader title={COMPOSER_COPY.pictures} as="h2" />
          {content.media.length === 0 ? (
            <p className="text-small text-muted-foreground">{COMPOSER_COPY.firstHint}</p>
          ) : (
            <ol className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {content.media.map((m, i) => (
                <li key={m.id} className="relative size-24 shrink-0 overflow-hidden rounded-card bg-muted">
                  {m.src && !m.missing && <NextImage src={m.src} alt={COMPOSER_COPY.pictureAlt(i + 1)} fill sizes={STRIP_SIZES} className="object-cover" />}
                  {m.missing && (
                    <span className="absolute inset-0 flex items-center justify-center bg-muted text-muted-foreground">
                      <Icon name="no-photo" label={COMPOSER_COPY.missing} />
                    </span>
                  )}
                  {m.kind === POST_MEDIA_KIND.VIDEO && (
                    <span className="absolute bottom-1 left-1 rounded-full bg-scrim/80 p-1 text-hero-foreground">
                      <Icon name="video" size="sm" />
                    </span>
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="inverse" shape="icon" size="sm" className="absolute right-1 top-1" aria-label={COMPOSER_COPY.pictureMenu(i + 1)}>
                        <Icon name="more" size="sm" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {i > 0 && <DropdownMenuItem onSelect={() => move(i, -1)}>{COMPOSER_COPY.moveLeft}</DropdownMenuItem>}
                      {i < content.media.length - 1 && <DropdownMenuItem onSelect={() => move(i, 1)}>{COMPOSER_COPY.moveRight}</DropdownMenuItem>}
                      <DropdownMenuItem onSelect={() => update((c) => ({ ...c, media: c.media.filter((x) => x.id !== m.id) }))}>{COMPOSER_COPY.remove}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              ))}
            </ol>
          )}
          {content.media.some((m) => m.missing) && <p className="text-small text-destructive">{COMPOSER_COPY.missing}</p>}
          {shapeLine(content.media) && <p className="text-small text-muted-foreground">{shapeLine(content.media)}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setPicking(true)}>
              <Icon name="add-photo" className="mr-1" />
              {COMPOSER_COPY.addPictures}
            </Button>
            <PostPictureMaker
              orgId={orgId}
              flush={draft.flush}
              full={content.media.length >= POST_MEDIA_MAX}
              onMade={(made) => update((c) => (c.media.some((m) => m.id === made.id) ? c : { ...c, media: [...c.media, made] }))}
            />
          </div>
          <MediaLibraryPicker
            orgId={orgId}
            open={picking}
            onOpenChange={setPicking}
            taken={taken}
            onPick={pick}
            onUnpick={unpick}
            kinds={["IMAGE", "VIDEO"]}
            title={COMPOSER_COPY.pickerTitle}
            description={content.media.length >= POST_MEDIA_MAX ? COMPOSER_COPY.carouselFull : COMPOSER_COPY.pickerDescription}
          />
          {problem("mediaIds") && <p className="text-small text-destructive">{problem("mediaIds")}</p>}
        </section>

        {/* 2. Where */}
        <section id="composer-destinations" className="space-y-3">
          <SectionHeader title={COMPOSER_COPY.where} as="h2" />
          <div className="flex flex-wrap gap-2" role="group" aria-label={COMPOSER_COPY.where}>
            {POST_DESTINATION_KINDS.map((kind) => {
              const on = picked.includes(kind);
              const place = PLACE_COPY[kind].place;
              return (
                <Button key={kind} type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} onClick={() => togglePlace(kind)}>
                  {on && <Icon name="done" className="mr-1" />}
                  {context.connected[kind] ? place : COMPOSER_COPY.notConnected(place)}
                </Button>
              );
            })}
          </div>
          {waiting.map((platform) => (
            <p key={platform} className="text-small text-muted-foreground">
              {COMPOSER_COPY.keepReady(platform)}{" "}
              <Link href={ROUTES.org.channels(orgId)} prefetch={false} className="font-semibold text-primary underline-offset-4 hover:underline">
                {COMPOSER_COPY.connectNow}
              </Link>
            </p>
          ))}
          {content.media.length > 1 && picked.some((k) => k !== POST_DESTINATION_KIND.IG_FEED) && (
            <p className="text-small text-muted-foreground">{COMPOSER_COPY.storyFirst}</p>
          )}
          {problem("destinations") && <p className="text-small text-destructive">{problem("destinations")}</p>}
        </section>

        {/* 3. Caption */}
        <section id="composer-caption" className="space-y-2">
          {onlyStory ? (
            <>
              <SectionHeader title={COMPOSER_COPY.caption} as="h2" />
              <p className="text-small text-muted-foreground">{COMPOSER_COPY.storyNoCaption}</p>
            </>
          ) : (
            <>
              <Label htmlFor={captionId} className="text-title">
                {COMPOSER_COPY.caption}
              </Label>
              <CaptionWriter
                orgId={orgId}
                flush={draft.flush}
                hasProducts={content.products.length > 0}
                caption={content.caption}
                onCaption={captionWritten}
                onWriting={setWriting}
              />
              {writing && <Skeleton className="h-24 w-full" />}
              <Textarea
                ref={captionBox}
                hidden={writing}
                id={captionId}
                value={content.caption}
                onChange={(event) => update((c) => ({ ...c, caption: event.target.value }))}
                placeholder={COMPOSER_COPY.captionPlaceholder}
                rows={4}
                className="max-h-56 overflow-y-auto"
                aria-invalid={problem("caption") ? true : undefined}
                aria-describedby={problem("caption") ? `${captionId}-error` : undefined}
              />
              {commentable && (
                <CaptionKeywordHint caption={content.caption} keyword={comments.settings.keyword} on={commentRuleOn(comments, productNames.length)} onAdd={captionWritten} />
              )}
              <CaptionPriceNote orgId={orgId} postId={initial?.post.id ?? null} caption={content.caption} flush={draft.flush} adopt={draft.adopt} />
              {captionCounter(content.caption) && <p className="text-caption tabular-nums text-muted-foreground">{captionCounter(content.caption)}</p>}
              {problem("caption") && (
                <p id={`${captionId}-error`} className="text-small text-destructive">
                  {problem("caption")}
                </p>
              )}
            </>
          )}
        </section>

        {/* 4. Products */}
        <section id="composer-productIds" className="space-y-2">
          <SectionHeader title={COMPOSER_COPY.products} description={`${COMPOSER_COPY.productsQuestion} ${COMPOSER_COPY.productsWhy}`} as="h2" />
          <PostProductsField
            value={content.products}
            onChange={(products) => update((c) => ({ ...c, products }))}
            searchPath={productSearchPath}
            initial={initialProducts}
            error={problem("productIds")}
          />
        </section>

        {/* 5. More for Instagram (instagram-publishing ux.md) */}
        {igPicked && (
          <PostInstagramFold
            orgId={orgId}
            value={content.instagram}
            onChange={(instagram) => update((c) => ({ ...c, instagram }))}
            media={content.media}
            destinations={picked}
          />
        )}

        {/* 6. Comment-to-DM */}
        <CommentRulePanel
          rule={comments}
          commentable={commentable}
          productNames={productNames}
          productKey={content.products.map((p) => p.id).join(",")}
        />

        {/* 7. When */}
        <section id="composer-at" className="space-y-2">
          <SectionHeader title={COMPOSER_COPY.when} as="h2" />
          <PostWhenPicker value={at} onChange={setAt} error={problem("at")} now={now} />
        </section>

        {note && (
          <p className="flex gap-2 rounded-card bg-muted p-3 text-small" role="note">
            <Icon name="info" className="shrink-0" />
            {note}
          </p>
        )}
      </div>

      {/* The live preview beside the form from desktop; a TaskDialog behind Preview below it. */}
      <aside className="hidden lg:block">
        <div className="sticky top-4 space-y-2">
          <SectionHeader title={COMPOSER_COPY.preview} as="h2" />
          {preview}
        </div>
      </aside>
      <TaskDialog open={previewing} onOpenChange={setPreviewing} title={COMPOSER_COPY.previewTitle}>
        <div className="min-h-0 flex-1 overflow-y-auto">{preview}</div>
      </TaskDialog>

      <ActionBar
        className="-mx-4 lg:col-span-2 md:mx-0"
        status={
          <span className="space-y-0.5">
            {someWaiting && <span className="block">{COMPOSER_COPY.waitsLine(waiting.join(", "))}</span>}
            {schedule.failed === RETRYABLE && <span className="block text-destructive">{COMPOSER_COPY.retryable}</span>}
            {schedule.failed && schedule.failed !== RETRYABLE && <span className="block text-destructive">{schedule.failed}</span>}
            {schedule.slow && <span className="block">{COMPOSER_COPY.slow}</span>}
            {statusLine && <span className="block">{statusLine}</span>}
          </span>
        }
      >
        <Button type="button" variant="outline" className="lg:hidden" onClick={() => setPreviewing(true)}>
          {COMPOSER_COPY.preview}
        </Button>
        <Button type="button" pending={schedule.pending} onClick={() => void submit()}>
          {schedule.pending ? pendingLabel(mainLabel) : mainLabel}
        </Button>
      </ActionBar>
    </div>
  );
}

function pendingLabel(label: string): string {
  if (label === COMPOSER_COPY.postNow) return COMPOSER_COPY.posting;
  if (label === COMPOSER_COPY.saveChanges || label === COMPOSER_COPY.savePost) return COMPOSER_COPY.saving;
  return COMPOSER_COPY.scheduling;
}

/** What the post will look like (ux.md journey 2): Instagram's post at its crop with Square / Portrait, its story fitted on a blurred fill. */
function PostPreview({ content, onAspect }: { content: PostContentState; onAspect: (aspect: IgAspect) => void }) {
  const first = content.media.find((m) => m.src && !m.missing);
  const hasPost = content.destinations.includes(POST_DESTINATION_KIND.IG_FEED);
  const hasStory = content.destinations.includes(POST_DESTINATION_KIND.IG_STORY);
  const [tab, setTab] = useState<"post" | "story">("post");
  const showing = hasStory && (!hasPost || tab === "story") ? "story" : "post";
  const portrait = content.instagram.aspect === IG_ASPECT.PORTRAIT;
  return (
    <div className="space-y-2">
      {hasPost && hasStory && (
        <div className="flex gap-2" role="group" aria-label={COMPOSER_COPY.preview}>
          <Button type="button" size="sm" variant={showing === "post" ? "default" : "outline"} aria-pressed={showing === "post"} onClick={() => setTab("post")}>
            {INSTAGRAM_FOLD_COPY.previewPost}
          </Button>
          <Button type="button" size="sm" variant={showing === "story" ? "default" : "outline"} aria-pressed={showing === "story"} onClick={() => setTab("story")}>
            {INSTAGRAM_FOLD_COPY.previewStory}
          </Button>
        </div>
      )}
      <div className="space-y-2 overflow-hidden rounded-card border border-border bg-card">
        {showing === "story" ? (
          <div className="relative mx-auto aspect-9/16 max-h-160 overflow-hidden bg-muted">
            {first?.src && (
              <>
                <NextImage src={first.src} alt="" fill sizes={PREVIEW_SIZES} className="scale-110 object-cover blur-xl" />
                <NextImage src={first.src} alt="" fill sizes={PREVIEW_SIZES} className="object-contain" />
              </>
            )}
          </div>
        ) : (
          <>
            <div className={`relative bg-muted ${portrait ? "aspect-4/5" : "aspect-square"}`}>
              {first?.src ? (
                <NextImage src={first.src} alt="" fill sizes={PREVIEW_SIZES} className="object-cover" />
              ) : (
                <span className="absolute inset-0 flex items-center justify-center text-muted-foreground">
                  <Icon name="photo" size="lg" />
                </span>
              )}
            </div>
            <p className="whitespace-pre-line px-3 pb-3 text-small">{content.caption}</p>
          </>
        )}
      </div>
      {showing === "post" && hasPost && (
        <div className="flex gap-2" role="group" aria-label={INSTAGRAM_FOLD_COPY.previewPost}>
          {[IG_ASPECT.SQUARE, IG_ASPECT.PORTRAIT].map((a) => (
            <Button key={a} type="button" size="sm" variant={content.instagram.aspect === a ? "default" : "outline"} aria-pressed={content.instagram.aspect === a} onClick={() => onAspect(a)}>
              {a === IG_ASPECT.SQUARE ? INSTAGRAM_FOLD_COPY.square : INSTAGRAM_FOLD_COPY.portrait}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
