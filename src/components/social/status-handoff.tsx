"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";

import { ActionBar } from "@/components/shared/action-bar";
import { orgMediaApiClient } from "@/components/org/orgMediaApiClient";
import { LockedAction } from "@/components/subscriptions/locked-action";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { formatDate, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { POST_DESTINATION_STATE, STATUS_FILE_KIND, type StatusFileDTO, type StatusHandoffDTO } from "@server/social/post.types";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { STATUS_HANDOFF_COPY as C } from "./social-copy";
import {
  SHARE_PHASE,
  useCanShareFiles,
  useCopyCaption,
  useFirstUse,
  useStatusFiles,
  useStatusMarks,
  useStatusShare,
} from "./useStatusHandoff";

interface StatusHandoffProps {
  orgId: string;
  handoff: StatusHandoffDTO;
  /** "Open this on your phone", drawn on the server. */
  qr: ReactNode;
  /** "1 of 3" when more than one Status is waiting (journey 2). */
  step: { at: number; of: number } | null;
  nextHref: string | null;
  homeHref: string;
}

/** "Fri 6:00 pm", in the store's zone so server and phone print the same. */
const dueLabel = (at: string) => `${formatDate(at, { weekday: "short" })} ${formatTime(at)}`;

/**
 * The Status handoff (whatsapp-status-kit ux.md, D3, D4): the picture at 9:16 and the caption, one tap to
 * WhatsApp's share sheet, and the shop's word that it is posted. Where files can't be shared, Download picture,
 * Copy caption and a QR to open this on the phone (R4).
 */
export function StatusHandoff({ orgId, handoff, qr, step, nextHref, homeHref }: StatusHandoffProps) {
  const { status, caption, files } = handoff;
  const marks = useStatusMarks(orgId, status.postId, status.state);
  const canShare = useCanShareFiles();
  const ready = marks.state === POST_DESTINATION_STATE.READY;
  const loaded = useStatusFiles(orgId, files, canShare === true && ready);
  const sharing = useStatusShare(caption, loaded.data);
  const copy = useCopyCaption(caption);
  const firstUse = useFirstUse();

  const stepper = step && (
    <div className="flex items-center justify-between gap-3">
      <p className="text-small text-muted-foreground">{C.step(step.at, step.of)}</p>
      {nextHref && (
        <Button asChild variant="ghost" size="sm">
          <Link href={nextHref}>
            {C.next}
            <Icon name="next" size="sm" />
          </Link>
        </Button>
      )}
    </div>
  );

  if (marks.state === POST_DESTINATION_STATE.PUBLISHED || marks.state === POST_DESTINATION_STATE.SKIPPED) {
    const posted = marks.state === POST_DESTINATION_STATE.PUBLISHED;
    return (
      <section className="flex flex-col items-start gap-4 py-6" aria-live="polite">
        <Icon name={posted ? "success" : "info"} size="2xl" className={posted ? "text-success" : "text-muted-foreground"} />
        <h2 className="text-title font-semibold">{posted ? C.postedDone : C.skippedTitle}</h2>
        <Button asChild variant={nextHref ? "default" : "outline"}>
          <Link href={nextHref ?? homeHref}>{nextHref ? C.next : C.backToHome}</Link>
        </Button>
      </section>
    );
  }

  // The QR is for a device that can't share at all; files that didn't load or a refused share fall back to Download.
  const qrShown = canShare === false;
  const downloads = qrShown || loaded.error !== null || sharing.refused;
  const shareShown = canShare === true && !downloads;
  const shared = sharing.phase === SHARE_PHASE.SHARED;
  const lead = shared || downloads;
  const posted = (
    <LockedAction feature={FEATURE.SOCIAL_SELLING} label={C.posted} variant={lead ? "default" : "outline"}>
      <Button variant={lead ? "default" : "outline"} pending={marks.posted.isLoading} onClick={() => void marks.posted.mutate()}>
        {C.posted}
      </Button>
    </LockedAction>
  );

  return (
    <div className="space-y-6">
      {stepper}
      {status.missed && status.dueAt && (
        <p className="text-small font-medium text-warning">{C.notPosted(dueLabel(status.dueAt))}</p>
      )}

      <div className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0">
        <div className="space-y-6">
          <Pictures orgId={orgId} files={files} downloads={downloads} />

          <section className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-label uppercase text-muted-foreground">{C.captionLabel}</h2>
              {caption && (
                <Button variant="outline" size="sm" onClick={() => void copy.copy()}>
                  <Icon name={copy.copied ? "done" : "copy"} size="sm" />
                  {copy.copied ? C.copied : C.copyCaption}
                </Button>
              )}
            </div>
            {/* About six lines, then it scrolls; Copy caption stays above it. */}
            <p className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-field border border-border p-3 text-body" data-testid="status-caption">
              {caption || C.noCaption}
            </p>
          </section>
        </div>

        {qrShown && (
          <section className="space-y-3 rounded-card border border-border p-4 lg:order-first">
            <h2 className="text-title font-semibold">{C.openOnPhone}</h2>
            <p className="text-small text-muted-foreground">{C.openOnPhoneHint}</p>
            <div className="w-48 max-w-full">{qr}</div>
          </section>
        )}
      </div>

      <ActionBar status={shareShown && !shared && firstUse.first ? C.firstUse : undefined}>
        {status.missed && (
          <LockedAction feature={FEATURE.SOCIAL_SELLING} label={C.skip} variant="ghost">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" shape="icon" className="size-10" aria-label={C.more}>
                  <Icon name="more" size="sm" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => void marks.skipped.mutate()}>{C.skip}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </LockedAction>
        )}
        {shareShown && (shared ? (
          <>
            <Button variant="outline" onClick={() => void sharing.share()}>
              {C.shareAgain}
            </Button>
            {posted}
          </>
        ) : (
          <>
            {posted}
            <Button
              pending={sharing.phase === SHARE_PHASE.SHARING || loaded.loading}
              onClick={() => {
                firstUse.seen();
                void sharing.share();
              }}
            >
              <Icon name="share" size="sm" />
              {sharing.phase === SHARE_PHASE.SHARING ? C.sharing : C.share}
            </Button>
          </>
        ))}
        {!shareShown && posted}
      </ActionBar>
    </div>
  );
}

const video = (file: StatusFileDTO) => file.kind === STATUS_FILE_KIND.VIDEO;

/** The picture at 9:16, or each picture of a carousel side by side; a Download under each where sharing can't. */
function Pictures({ orgId, files, downloads }: { orgId: string; files: StatusFileDTO[]; downloads: boolean }) {
  const one = files.length === 1;
  return (
    <ul className={cn("flex gap-3", one ? "justify-center" : "overflow-x-auto pb-1")}>
      {files.map((file, i) => (
        <li key={file.assetId} className={cn("shrink-0 space-y-2", one ? "w-full max-w-xs" : "w-40")}>
          <div className="relative flex aspect-9/16 items-center justify-center overflow-hidden rounded-card bg-muted">
            {file.previewUrl ? (
              <Image src={file.previewUrl} alt={video(file) ? C.videoAlt(i + 1) : C.pictureAlt(i + 1)} fill sizes={one ? "20rem" : "10rem"} className="object-contain" />
            ) : (
              <Icon name="video" size="2xl" label={C.videoAlt(i + 1)} className="text-muted-foreground" />
            )}
          </div>
          {downloads && (
            <Button asChild variant="outline" className="w-full">
              <a href={orgMediaApiClient.downloadHref(orgId, file.assetId)} download>
                <Icon name="download" size="sm" />
                {video(file) ? C.downloadVideo : C.download}
              </a>
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
