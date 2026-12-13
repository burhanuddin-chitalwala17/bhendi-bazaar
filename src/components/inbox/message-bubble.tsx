"use client";

import { useState } from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { formatTime } from "@/lib/format";
import { ROUTES } from "@server/shared/routes";
import { INBOX_MESSAGE_KIND, MESSAGE_AUTHOR, MESSAGE_DIRECTION, MESSAGE_STATE } from "@server/inbox/inbox.types";
import type { InboxPlatform, MessageDTO } from "@server/inbox/inbox-view.types";
import { COMMENT_COPY, KIND_NAME, PLATFORM_NAME, RETRYABLE_ERRORS, THREAD_COPY, notSentAction, notSentReason } from "./inbox-copy";
import { inboxApiClient } from "./inboxApiClient";
import { useHoldCountdown } from "./useHoldCountdown";
import { VoiceNote } from "./voice-note";
import { InboxMedia } from "./inbox-media";
import { OrderCard } from "./order-card";
import { APP_URL } from "./inbox-format";

/** A message folds past this many lines (ux "Long content"). */
export const FOLD_LINES = 12;

const TICKS: Partial<Record<string, string>> = {
  [MESSAGE_STATE.SENT]: THREAD_COPY.ticks.SENT,
  [MESSAGE_STATE.DELIVERED]: THREAD_COPY.ticks.DELIVERED,
  [MESSAGE_STATE.READ]: THREAD_COPY.ticks.READ,
};

/** Who sent one of the shop's messages, to members only (R3): a first name, the app, or Automatic. */
export function senderOf(message: MessageDTO, names: Record<string, string>): string | null {
  if (message.direction !== MESSAGE_DIRECTION.OUT) return null;
  if (message.author === MESSAGE_AUTHOR.AUTOMATIC) return THREAD_COPY.automatic;
  if (message.author === MESSAGE_AUTHOR.APP) return THREAD_COPY.fromApp;
  return (message.memberId && names[message.memberId]) || THREAD_COPY.yourTeam;
}

function Body({ orgId, platform, message, app }: { orgId: string; platform: InboxPlatform; message: MessageDTO; app: string }) {
  const [open, setOpen] = useState(false);
  const { kind, body } = message;

  if (kind === INBOX_MESSAGE_KIND.UNSUPPORTED) {
    return (
      <a href={APP_URL[platform]} target="_blank" rel="noreferrer" className="text-small italic underline">
        {THREAD_COPY.unknown(message.label, app)}
      </a>
    );
  }
  if (kind === INBOX_MESSAGE_KIND.CART && message.direction === MESSAGE_DIRECTION.IN) return <OrderCard orgId={orgId} messageId={message.id} />;
  if (kind === INBOX_MESSAGE_KIND.AUDIO && message.hasAttachment) return <VoiceNote src={inboxApiClient.mediaUrl(orgId, message.id)} />;
  if (kind === INBOX_MESSAGE_KIND.LOCATION) {
    const { place, latitude, longitude } = message.location ?? { place: null, latitude: null, longitude: null };
    return (
      <p className="text-body">
        <Icon name="location" size="sm" className="mr-1 inline" />
        {place ?? KIND_NAME[kind]}
        {latitude !== null && longitude !== null && (
          <a className="ml-2 text-small text-primary underline" href={`https://maps.google.com/?q=${latitude},${longitude}`} target="_blank" rel="noreferrer">
            {THREAD_COPY.openMap}
          </a>
        )}
      </p>
    );
  }

  const inline = message.hasAttachment && (kind === INBOX_MESSAGE_KIND.IMAGE || kind === INBOX_MESSAGE_KIND.VIDEO);
  const named = kind !== INBOX_MESSAGE_KIND.TEXT && !inline ? KIND_NAME[kind] ?? message.label : null;
  const long = (body?.split("\n").length ?? 0) > FOLD_LINES || (body?.length ?? 0) > FOLD_LINES * 60;
  return (
    <div className="flex flex-col gap-1">
      {inline && <InboxMedia kind={kind} src={inboxApiClient.mediaUrl(orgId, message.id)} />}
      {named && (
        <p className="text-small font-medium">
          {message.hasAttachment ? (
            <a href={inboxApiClient.mediaUrl(orgId, message.id)} target="_blank" rel="noreferrer" className="underline">{named}</a>
          ) : (
            named
          )}
        </p>
      )}
      {body && <p className={cn("whitespace-pre-wrap break-words text-body", long && !open && "line-clamp-12")}>{body}</p>}
      {long && (
        <Button variant="link" size="sm" className="h-auto self-start p-0" onClick={() => setOpen((v) => !v)}>
          {open ? THREAD_COPY.showLess : THREAD_COPY.showMore}
        </Button>
      )}
    </div>
  );
}

function OutState({ orgId, message, app, onUndo, onRetry }: { orgId: string; message: MessageDTO; app: string; onUndo: () => void; onRetry: () => void }) {
  const left = useHoldCountdown(message.state === MESSAGE_STATE.HELD ? message.sendAfter : null);
  switch (message.state) {
    case MESSAGE_STATE.HELD:
      // At 0 it is going: Undo would only meet "too late", so it shows as sending until the feed says.
      if (left === 0) return <span>{THREAD_COPY.sending}</span>;
      return (
        <span className="flex items-center gap-1">
          {THREAD_COPY.held(left)}
          <Button variant="link" size="sm" className="px-2 font-semibold" onClick={onUndo}>{THREAD_COPY.undo}</Button>
        </span>
      );
    case MESSAGE_STATE.QUEUED:
    case MESSAGE_STATE.CLAIMED:
      return (
        <span className="flex items-center gap-1">
          <Icon name="time" size="xs" />
          {THREAD_COPY.sending}
        </span>
      );
    case MESSAGE_STATE.FAILED: {
      const action = notSentAction(message.errorCode);
      return (
        <span className="flex flex-wrap items-center gap-x-2 text-destructive">
          {THREAD_COPY.notSent} · {notSentReason(message.errorCode, app)}
          {RETRYABLE_ERRORS.has(message.errorCode ?? "") && message.kind !== INBOX_MESSAGE_KIND.TEMPLATE && (
            <Button variant="link" size="sm" className="px-2 font-semibold" onClick={onRetry}>{THREAD_COPY.tryAgain}</Button>
          )}
          {action && (
            <Button asChild variant="link" size="sm" className="px-2 font-semibold">
              <Link href={ROUTES.org.messaging(orgId, { limit: true })} prefetch={false}>{action}</Link>
            </Button>
          )}
        </span>
      );
    }
    case MESSAGE_STATE.UNCERTAIN:
      return <span className="text-warning">{THREAD_COPY.uncertain}</span>;
    default:
      return message.state ? <span>{TICKS[message.state] ?? null}</span> : null;
  }
}

/**
 * One message (ux "The thread"): the buyer's on the left, the shop's on the right with who sent it
 * under it, its ticks, the hold with Undo (Q16), and Not sent with Try again (R9).
 */
export function MessageBubble({
  orgId,
  platform,
  message,
  names,
  onUndo,
  onRetry,
  hide,
}: {
  orgId: string;
  platform: InboxPlatform;
  message: MessageDTO;
  names: Record<string, string>;
  onUndo: (id: string) => void;
  onRetry: (id: string) => void;
  /** Hide and Unhide on the platform, for a person's comment where the platform offers it (inbox-instagram D4). */
  hide?: { busy: boolean; set: (id: string, hidden: boolean) => void };
}) {
  const out = message.direction === MESSAGE_DIRECTION.OUT;
  const app = PLATFORM_NAME[platform];
  const sender = senderOf(message, names);
  const pending = message.state === MESSAGE_STATE.HELD || message.state === MESSAGE_STATE.QUEUED || message.state === MESSAGE_STATE.CLAIMED;
  return (
    <li className={cn("flex flex-col gap-1", out ? "items-end" : "items-start")}>
      <div
        className={cn(
          "rounded-card px-3 py-2 md:max-w-md",
          out ? "ml-10 bg-primary/10 text-foreground" : "mr-10 bg-muted text-foreground",
          message.state === MESSAGE_STATE.HELD && "opacity-50",
          pending && message.state !== MESSAGE_STATE.HELD && "opacity-60",
          message.hidden && "opacity-50",
        )}
      >
        <Body orgId={orgId} platform={platform} message={message} app={app} />
      </div>
      <p className="flex flex-wrap items-center gap-x-1.5 px-1 text-caption text-muted-foreground">
        {sender && <span className="font-medium">{sender}</span>}
        {sender && <span aria-hidden>·</span>}
        <time dateTime={message.sentAt}>{formatTime(message.sentAt)}</time>
        {out && (
          <>
            <span aria-hidden>·</span>
            <OutState orgId={orgId} message={message} app={app} onUndo={() => onUndo(message.id)} onRetry={() => onRetry(message.id)} />
          </>
        )}
        {hide && !out && message.hidden && (
          <>
            <span aria-hidden>·</span>
            <span>{COMMENT_COPY.hidden(app)}</span>
          </>
        )}
        {hide && !out && (
          <Button variant="link" size="sm" className="px-2 font-semibold" pending={hide.busy} onClick={() => hide.set(message.id, !message.hidden)}>
            {message.hidden ? COMMENT_COPY.unhide : hide.busy ? COMMENT_COPY.hiding : COMMENT_COPY.hide(app)}
          </Button>
        )}
      </p>
    </li>
  );
}
