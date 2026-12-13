"use client";

import { Fragment, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { CONVERSATION_ACTION } from "@server/channels/conversation-source.types";
import { CONVERSATION_KIND, INBOX_MESSAGE_KIND, MESSAGE_AUTHOR, MESSAGE_DIRECTION } from "@server/inbox/inbox.types";
import { REPLY_BOX } from "@server/inbox/inbox-view.types";
import type { ShareableRequestDTO, SupportShareDTO } from "@server/inbox/inbox-privacy.types";
import type { ConversationDetailsDTO, MessageDTO, ThreadDTO } from "@server/inbox/inbox-view.types";
import { CommentReply } from "./comment-reply";
import { DetailsBody, DetailsSheet } from "./details-sheet";
import { COMMENT_COPY, SHARE_COPY, THREAD_COPY } from "./inbox-copy";
import { dayOf, personOf, untilOf } from "./inbox-format";
import { MessageBubble } from "./message-bubble";
import { ReplyBox } from "./reply-box";
import { ShareSheet } from "./share-sheet";
import { useChangeFeed } from "./useChangeFeed";
import { useReplyBox } from "./useReplyBox";
import { TemplatePicker } from "./template-picker";
import { useTemplatePicker } from "./useTemplatePicker";
import { useSupportShare } from "./useSupportShare";
import { useCommentHidden } from "./useCommentHidden";
import { usePrivateReply } from "./usePrivateReply";
import { useThread } from "./useThread";
import { refreshInboxCounts } from "./useInboxCounts";

interface ThreadViewProps {
  orgId: string;
  memberId: string;
  initial: ThreadDTO & { after: string; messagesAfter: string | null };
  names: Record<string, string>;
  share: SupportShareDTO | null;
  requests: readonly ShareableRequestDTO[];
  details: ConversationDetailsDTO;
  /** The page's own title and back link, drawn by the server. */
  header: React.ReactNode;
  /** A comment thread's post (Q29), drawn by the server above the messages. */
  top?: React.ReactNode;
}

/**
 * A conversation (ux "The thread"; R2, R3, R5–R9): messages oldest first with day dividers, the
 * handover line, live changes from the feed, and the reply box at the foot.
 */
export function ThreadView({ orgId, memberId, initial, names, share, requests, details, header, top }: ThreadViewProps) {
  // Read, the thread leaves the counts: they are read again, the page is not.
  const thread = useThread(orgId, initial, () => void refreshInboxCounts(orgId));
  const sharing = useSupportShare(orgId, initial.conversation.id, share);
  const { conversation, messages } = thread;
  const foot = useRef<HTMLDivElement>(null);
  const newest = messages.at(-1)?.id;

  const reply = useReplyBox(orgId, conversation.id, {
    sent: (sent, text, mediaId) => {
      const local: MessageDTO = {
        id: sent.id,
        direction: MESSAGE_DIRECTION.OUT,
        author: MESSAGE_AUTHOR.MEMBER,
        memberId,
        kind: mediaId ? INBOX_MESSAGE_KIND.IMAGE : INBOX_MESSAGE_KIND.TEXT,
        label: null,
        body: text || null,
        location: null,
        hasAttachment: mediaId !== null,
        refersTo: null,
        hidden: false,
        state: sent.state,
        errorCode: null,
        sendAfter: sent.sendAfter,
        sentAt: new Date().toISOString(),
        changeSeq: "0",
      };
      thread.addLocal(local);
    },
    moved: (id, state) => thread.patchLocal(id, { state, errorCode: null, sendAfter: null }),
  });

  const templates = useTemplatePicker(orgId, conversation.id, (template, answer) =>
    thread.addLocal({
      id: answer.message.id,
      direction: MESSAGE_DIRECTION.OUT,
      author: MESSAGE_AUTHOR.MEMBER,
      memberId,
      kind: INBOX_MESSAGE_KIND.TEMPLATE,
      label: null,
      body: template.preview,
      location: null,
      hasAttachment: false,
      refersTo: null,
      hidden: false,
      state: answer.message.state,
      errorCode: answer.errorCode,
      sendAfter: null,
      sentAt: new Date().toISOString(),
      changeSeq: "0",
    }),
  );

  const hiding = useCommentHidden(orgId, conversation.id, (id, hidden) => thread.patchLocal(id, { hidden }));
  const dm = usePrivateReply(orgId, conversation.id);
  const comment = conversation.kind === CONVERSATION_KIND.COMMENT;
  const canHide = comment && conversation.reply.state !== REPLY_BOX.DISCONNECTED && conversation.actions.includes(CONVERSATION_ACTION.HIDE_COMMENT);
  const live = conversation.reply.state !== REPLY_BOX.DISCONNECTED && conversation.reply.state !== REPLY_BOX.NOT_READY;
  const privately = comment && live && conversation.privateReply && conversation.actions.includes(CONVERSATION_ACTION.PRIVATE_REPLY) ? conversation.privateReply : null;

  useChangeFeed(orgId, { after: initial.after, conversationId: conversation.id, messagesAfter: initial.messagesAfter }, thread.applyChanges);

  // Newest at the foot, scrolled there; an older page loading above keeps its place.
  useEffect(() => {
    foot.current?.scrollIntoView({ block: "end" });
  }, [newest]);

  return (
    <div className="xl:grid xl:grid-cols-3 xl:gap-6">
      <div className="flex flex-col gap-3 xl:col-span-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">{header}</div>
          <div className="flex shrink-0 items-center">
            <div className="xl:hidden">
              <DetailsSheet orgId={orgId} conversation={conversation} details={details} />
            </div>
            <ShareSheet orgId={orgId} requests={requests} sharing={sharing} />
          </div>
        </div>

        {sharing.share && (
          <p role="note" className="flex flex-wrap items-center gap-x-2 rounded-card bg-muted px-3 py-2 text-small">
            {SHARE_COPY.sharedUntil(untilOf(sharing.share.until))}
            <Button variant="link" size="sm" className="h-auto p-0" pending={sharing.stop.isLoading} onClick={() => void sharing.stop.mutate().catch(() => undefined)}>
              {SHARE_COPY.stop}
            </Button>
          </p>
        )}

        {top}

        {thread.older && (
          <Button variant="ghost" size="sm" className="self-center" pending={thread.loadingOlder} onClick={() => void thread.loadOlder()}>
            {THREAD_COPY.older}
          </Button>
        )}
        {thread.olderError && <ErrorState description={THREAD_COPY.olderError} onRetry={() => void thread.loadOlder()} as="h3" />}

        <ol className="flex flex-1 flex-col gap-3" aria-label={personOf(conversation)}>
          {messages.map((message, i) => {
            const day = dayOf(message.sentAt);
            const divider = i === 0 || dayOf(messages[i - 1].sentAt) !== day;
            return (
              <Fragment key={message.id}>
                {divider && (
                  <li aria-hidden className="self-center rounded-full bg-muted px-3 py-0.5 text-caption text-muted-foreground">
                    {day}
                  </li>
                )}
                <MessageBubble
                  orgId={orgId}
                  platform={conversation.platform}
                  message={message}
                  names={names}
                  onUndo={(id) => void reply.undo.mutate(id).catch(() => undefined)}
                  onRetry={(id) => void reply.retry.mutate(id).catch(() => undefined)}
                  hide={canHide ? { busy: hiding.busy === message.id, set: hiding.set } : undefined}
                />
              </Fragment>
            );
          })}
          {conversation.needsYou && conversation.needsYouReason && THREAD_COPY.handover[conversation.needsYouReason] && (
            <li className="self-center text-center text-caption font-medium text-warning">{THREAD_COPY.handover[conversation.needsYouReason]}</li>
          )}
        </ol>
        <div ref={foot} />

        <div className="sticky bottom-tabbar z-10 bg-background pb-2 md:bottom-0">
          {privately ? (
            <CommentReply
              orgId={orgId}
              platform={conversation.platform}
              who={conversation.personHandle ? `@${conversation.personHandle}` : personOf(conversation)}
              state={privately}
              dm={dm}
              publicBox={<ReplyBox orgId={orgId} platform={conversation.platform} reply={conversation.reply} box={reply.form} sendLabel={COMMENT_COPY.reply} picture={false} />}
            />
          ) : (
            <ReplyBox orgId={orgId} platform={conversation.platform} reply={conversation.reply} box={reply.form} picture={!comment} templates={<TemplatePicker orgId={orgId} picker={templates} />} />
          )}
        </div>
      </div>
      {/* The third pane from xl: (ux "Details panel"); below it the ⓘ opens the same as a sheet. */}
      <aside aria-label={THREAD_COPY.details} className="hidden self-start rounded-card border border-border p-4 xl:sticky xl:top-0 xl:block">
        <DetailsBody orgId={orgId} conversation={conversation} details={details} />
      </aside>
    </div>
  );
}
