"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ContactLauncher } from "@/components/support/contact-launcher";
import { cn } from "@/lib/utils";
import { CHAT_AUTHOR, CHAT_SENTENCE, type ChatMessageDTO } from "@server/listing/chat/chat.types";
import { CHAT_COPY } from "./chat-copy";
import { openingLine, type LineContext } from "./chat-lines";
import { EARLIER, type EarlierState } from "./useChat";

interface Props {
  messages: readonly ChatMessageDTO[];
  context: LineContext;
  /** Nothing is open on this product: its opening line says so (C1 Empty). */
  nothingOpen: boolean;
  hasMore: boolean;
  earlier: EarlierState;
  newSinceId: string | null;
  onLoadEarlier: () => void;
  /** Something that belongs under one line, such as Undo under the set just saved. */
  after?: (message: ChatMessageDTO) => ReactNode;
}

/** Whose line it is, above it, when it is not the viewer's own (R14): the team's label, or another member's name. */
function senderOf(message: ChatMessageDTO): string | null {
  if (message.author.kind === CHAT_AUTHOR.TEAM) return CHAT_COPY.teamLabel;
  if (message.author.kind === CHAT_AUTHOR.SHOP && !message.author.mine) return message.author.name;
  return null;
}

function Line({ message, text, extra }: { message: ChatMessageDTO; text: string; extra?: ReactNode }) {
  const own = message.author.kind !== CHAT_AUTHOR.CHAT && message.author.mine && message.author.kind !== CHAT_AUTHOR.TEAM;
  const sender = senderOf(message);
  return (
    <li className={cn("flex flex-col gap-1", own ? "items-end" : "items-start")}>
      {sender && <span className="text-caption text-muted-foreground">{sender}</span>}
      <div
        className={cn(
          "max-w-prose whitespace-pre-line break-words rounded-card px-3 py-2 text-body",
          own ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
        )}
      >
        {text}
      </div>
      {extra}
      {message.sentence === CHAT_SENTENCE.OFF_TOPIC && (
        <ContactLauncher variant="outline" size="sm" className="min-h-10">
          {CHAT_COPY.help}
        </ContactLauncher>
      )}
    </li>
  );
}

/**
 * The messages, oldest first, with the earlier ones loading as the top comes into view (R15). Opened, it sits at the bottom;
 * earlier messages are put before what is shown without moving what the person is reading.
 */
export function MessageList({ messages, context, nothingOpen, hasMore, earlier, newSinceId, onLoadEarlier, after }: Props) {
  const top = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const scrolled = useRef(false);
  const before = useRef<{ firstId: string | null; height: number }>({ firstId: null, height: 0 });
  const firstId = messages[0]?.id ?? null;
  const lastId = messages[messages.length - 1]?.id ?? null;

  useLayoutEffect(() => {
    if (!scrolled.current && messages.length > 0) {
      scrolled.current = true;
      end.current?.scrollIntoView?.({ block: "end" });
    } else if (before.current.firstId && firstId !== before.current.firstId) {
      // Earlier lines came in above: keep the line the person was on where it was.
      window.scrollBy?.(0, document.documentElement.scrollHeight - before.current.height);
    }
    before.current = { firstId, height: document.documentElement.scrollHeight };
  }, [firstId, messages.length]);

  useEffect(() => {
    if (!lastId || !scrolled.current) return;
    // A reader up the page is not pulled down by a message arriving; the viewer's own line always shows.
    const root = document.documentElement;
    const near = root.scrollHeight - window.scrollY - window.innerHeight < 200;
    const own = messages[messages.length - 1]?.author.mine === true;
    if (near || own) end.current?.scrollIntoView?.({ block: "end" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId]);

  useEffect(() => {
    const node = top.current;
    if (!node || !hasMore || earlier !== EARLIER.IDLE || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onLoadEarlier();
    });
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [hasMore, earlier, onLoadEarlier, firstId]);

  return (
    <div className="space-y-3">
      <div ref={top}>
        {earlier === EARLIER.LOADING && (
          <p role="status" className="flex items-center justify-center gap-2 py-2 text-small text-muted-foreground">
            <Spinner />
            {CHAT_COPY.loadingEarlier}
          </p>
        )}
        {earlier === EARLIER.FAILED && (
          <p className="flex flex-wrap items-center justify-center gap-2 py-2 text-small text-muted-foreground">
            <span>{CHAT_COPY.earlierFailed} ·</span>
            <Button type="button" variant="link" size="sm" className="h-auto min-h-10 p-0" onClick={onLoadEarlier}>
              {CHAT_COPY.tryAgain}
            </Button>
          </p>
        )}
      </div>
      <ol aria-label={CHAT_COPY.messages} className="flex flex-col gap-3">
        {messages.map((message) => (
          <Fragment key={message.id}>
            {message.id === newSinceId && (
              <li role="separator" className="flex items-center gap-2 text-caption text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                {CHAT_COPY.newSince}
                <span className="h-px flex-1 bg-border" />
              </li>
            )}
            <Line message={message} text={openingLine(message, { ...context, nothingOpen })} extra={after?.(message)} />
          </Fragment>
        ))}
      </ol>
      <div ref={end} />
    </div>
  );
}

