"use client";

import Link from "next/link";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Textarea } from "@/components/ui/textarea";
import { ROUTES } from "@server/shared/routes";
import { SOCIAL_PLATFORM } from "@server/channels/social/types";
import { REPLY_TEXT_MAX } from "@server/inbox/inbox-send.types";
import { REPLY_BOX, type InboxPlatform, type ReplyBoxDTO } from "@server/inbox/inbox-view.types";
import { PLATFORM_NAME, REPLY_COPY } from "./inbox-copy";
import { APP_URL } from "./inbox-format";
import type { useReplyBox } from "./useReplyBox";
import { ReplyPicture } from "./reply-picture";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;


/** The line above the box: what the platform allows now (R6, Q7), or nothing when it allows anything. */
export function replyNote(reply: ReplyBoxDTO, platform: InboxPlatform, now = Date.now()): string | null {
  const app = PLATFORM_NAME[platform];
  switch (reply.state) {
    case REPLY_BOX.HUMAN_AGENT:
      return REPLY_COPY.humanAgent(reply.closesAt ? Math.max(1, Math.ceil((Date.parse(reply.closesAt) - now) / DAY_MS)) : 1);
    case REPLY_BOX.TEMPLATE_ONLY:
      return REPLY_COPY.templateOnly(reply.freeEndedAt ? Math.max(1, Math.floor((now - Date.parse(reply.freeEndedAt)) / HOUR_MS)) : 1);
    case REPLY_BOX.SHUT:
      return platform === SOCIAL_PLATFORM.INSTAGRAM ? REPLY_COPY.shutInstagram : REPLY_COPY.shut(app);
    case REPLY_BOX.DISCONNECTED:
      return REPLY_COPY.disconnected(app);
    case REPLY_BOX.NOT_READY:
      return REPLY_COPY.notReady(app);
    default:
      return null;
  }
}

/**
 * The reply box (ux "The reply box"): never disabled; what the platform does not allow says so above
 * it, Send explains a refusal on tap, and while sending a second tap joins the first.
 */
export function ReplyBox({
  orgId,
  platform,
  reply,
  box,
  templates,
  sendLabel = REPLY_COPY.send,
  picture = true,
}: {
  orgId: string;
  platform: InboxPlatform;
  reply: ReplyBoxDTO;
  box: ReturnType<typeof useReplyBox>["form"];
  /** Choose a template, shown once free replies have ended (inbox-whatsapp ux journey 3). */
  templates?: React.ReactNode;
  /** A comment's public answer says Reply (inbox-instagram ux journey 2). */
  sendLabel?: string;
  /** The 📷: not on a comment, whose public reply is words only. */
  picture?: boolean;
}) {
  const note = replyNote(reply, platform);
  const text = box.watch("text") ?? "";
  const over = text.length > REPLY_TEXT_MAX;
  const error = box.formState.errors.text?.message ?? box.formError;

  if (reply.state === REPLY_BOX.SHUT || reply.state === REPLY_BOX.DISCONNECTED) {
    const disconnected = reply.state === REPLY_BOX.DISCONNECTED;
    return (
      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <p role="note" className="text-small text-muted-foreground">{note}</p>
        <Button asChild variant="outline" size="lg" className="self-start">
          {disconnected ? (
            <Link href={ROUTES.org.channels(orgId)} prefetch={false}>{REPLY_COPY.reconnect}</Link>
          ) : (
            <a href={APP_URL[platform]} target="_blank" rel="noreferrer">{REPLY_COPY.openIn(PLATFORM_NAME[platform])}</a>
          )}
        </Button>
      </div>
    );
  }

  const field = (
    <>
      <Textarea
        {...box.register("text")}
        placeholder={REPLY_COPY.placeholder}
        aria-label={REPLY_COPY.label}
        aria-invalid={Boolean(error) || over}
        rows={1}
        className="max-h-40 min-h-11 flex-1"
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void box.onSubmit(event);
        }}
      />
      <Button type="submit" size="lg" pending={box.isSubmitting}>
        <Icon name="send" size="sm" />
        {sendLabel}
      </Button>
    </>
  );

  return (
    <form onSubmit={box.onSubmit} className="flex flex-col gap-2 border-t border-border pt-3" noValidate>
      {note && <p role="note" className="text-small text-muted-foreground">{note}</p>}
      {reply.state === REPLY_BOX.TEMPLATE_ONLY && templates}
      {reply.state === REPLY_BOX.TEMPLATE_ONLY || !picture ? (
        <div className="flex items-end gap-2">{field}</div>
      ) : (
        <ReplyPicture orgId={orgId} box={box}>{field}</ReplyPicture>
      )}
      <div className="flex items-start justify-between gap-2 text-caption">
        <span role="alert" className="text-destructive">{error}</span>
        {text.length > REPLY_TEXT_MAX * 0.8 && (
          <span className={cn("shrink-0 tabular-nums", over ? "text-destructive" : "text-muted-foreground")}>{REPLY_COPY.counter(text.length, REPLY_TEXT_MAX)}</span>
        )}
      </div>
    </form>
  );
}
