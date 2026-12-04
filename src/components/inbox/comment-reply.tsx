"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Textarea } from "@/components/ui/textarea";
import { ROUTES } from "@server/shared/routes";
import type { InboxPlatform, PrivateReplyStateDTO } from "@server/inbox/inbox-view.types";
import { COMMENT_COPY, PLATFORM_NAME } from "./inbox-copy";
import type { usePrivateReply } from "./usePrivateReply";

const MODE = { PUBLIC: "public", PRIVATE: "private" } as const;
type Mode = (typeof MODE)[keyof typeof MODE];

/**
 * A comment's reply (inbox-instagram ux journeys 2, 3): Public reply or Private DM. Private DM, once
 * sent or past its seven days, explains on tap rather than offering a box Instagram would refuse.
 */
export function CommentReply({
  orgId,
  platform,
  who,
  state,
  dm,
  publicBox,
}: {
  orgId: string;
  platform: InboxPlatform;
  /** "@handle", or the person's name when the platform gave no handle. */
  who: string;
  state: PrivateReplyStateDTO;
  dm: ReturnType<typeof usePrivateReply>;
  /** The ordinary reply box, which answers in public under the comment. */
  publicBox: React.ReactNode;
}) {
  const [mode, setMode] = useState<Mode>(MODE.PUBLIC);
  const answeredIn = dm.sentTo ?? (state.sentAt ? state.conversationId : null);
  const sent = Boolean(dm.sentTo ?? state.sentAt);
  const closed = !sent && state.closesAt !== null && Date.parse(state.closesAt) <= Date.now();
  const error = dm.form.formState.errors.text?.message ?? dm.form.formError;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={COMMENT_COPY.switchLabel}>
        {([MODE.PUBLIC, MODE.PRIVATE] as const).map((option) => (
          <Button
            key={option}
            type="button"
            role="radio"
            size="sm"
            aria-checked={mode === option}
            variant={mode === option ? "secondary" : "outline"}
            onClick={() => setMode(option)}
          >
            {option === MODE.PUBLIC ? COMMENT_COPY.public : COMMENT_COPY.private}
          </Button>
        ))}
        {answeredIn && (
          <Button asChild variant="link" size="sm" className="px-2">
            <Link href={ROUTES.org.inboxThread(orgId, answeredIn)} prefetch={false}>{COMMENT_COPY.answeredByDm}</Link>
          </Button>
        )}
      </div>

      {mode === MODE.PUBLIC ? (
        <>
          <p role="note" className="text-small text-muted-foreground">{COMMENT_COPY.publicLine}</p>
          {publicBox}
        </>
      ) : sent || closed ? (
        <p role="note" className="border-t border-border pt-3 text-small text-muted-foreground">
          {sent ? COMMENT_COPY.alreadySent : COMMENT_COPY.closed}
        </p>
      ) : (
        <form onSubmit={dm.form.onSubmit} className="flex flex-col gap-2 border-t border-border pt-3" noValidate>
          <p role="note" className="text-small text-muted-foreground">{COMMENT_COPY.privateLine(who, PLATFORM_NAME[platform])}</p>
          <div className="flex items-end gap-2">
            <Textarea
              {...dm.form.register("text")}
              aria-label={COMMENT_COPY.dmLabel}
              aria-invalid={Boolean(error)}
              rows={1}
              className="max-h-40 min-h-11 flex-1"
            />
            <Button type="submit" size="lg" pending={dm.form.isSubmitting}>
              <Icon name="send" size="sm" />
              {COMMENT_COPY.sendDm}
            </Button>
          </div>
          <span role="alert" className="text-caption text-destructive">{error}</span>
        </form>
      )}
    </div>
  );
}
